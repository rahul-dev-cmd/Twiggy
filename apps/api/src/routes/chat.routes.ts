import type { LanguageModel } from 'ai';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { McpClientLike } from '../agent/mcp-tools.js';
import type { AgentTokenPricing } from '../agent/model.js';
import { runAgentTurn } from '../agent/run-agent-turn.js';
import { AppError } from '../errors.js';
import type { ConversationStore } from '../repositories/conversation.store.js';

// Non-strict schema: any client-sent state (pendingConfirmationId, messages, userId,
// confirmHighValue, etc.) is silently stripped and never trusted.
const ChatRequestSchema = z.object({
  conversationId: z.string().trim().min(1).max(100).optional(),
  message: z.string().trim().min(1).max(2000),
  confirmAction: z.enum(['confirm_preview', 'confirm_high_value']).optional(),
});

export interface ChatRouterDeps {
  requireAuth: RequestHandler;
  rateLimiter: RequestHandler;
  conversationStore: ConversationStore;
  resolveModel: () => LanguageModel | null;
  resolveBackupModel?: () => LanguageModel | null;
  mcpUrl: string;
  maxSteps: number;
  timeoutMs: number;
  pricing?: AgentTokenPricing;
  now?: () => Date;
  mcpClientFactory?: (params: { mcpUrl: string; bearerToken: string }) => Promise<McpClientLike>;
}

function extractRawBearer(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const parts = authHeader.trim().split(/\s+/);
  return parts.length === 2 && parts[0]?.toLowerCase() === 'bearer' && parts[1] ? parts[1] : null;
}

function writeSseEvent(res: Response, event: string, data: unknown): void {
  if (res.writableEnded || res.destroyed) {
    return;
  }
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const flushable = res as Response & { flush?: () => void };
  if (typeof flushable.flush === 'function') {
    flushable.flush();
  }
}

export function createChatRouter(deps: ChatRouterDeps): Router {
  const router = Router();

  router.post(
    '/api/chat',
    deps.rateLimiter,
    deps.requireAuth,
    async (req: Request, res: Response) => {
      if (!req.user) {
        throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
      }
      const bearerToken = extractRawBearer(req.headers.authorization);
      if (!bearerToken) {
        throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
      }

      const input = ChatRequestSchema.parse(req.body);
      const model = deps.resolveModel();
      if (!model) {
        throw new AppError(
          503,
          'AGENT_NOT_CONFIGURED',
          'Genie agent is not configured (set AGENT_PROVIDER, AGENT_MODEL, and the matching API key).',
        );
      }

      // Check ownership before starting the SSE stream so unauthorized ids return HTTP 404.
      if (input.conversationId) {
        const owned = await deps.conversationStore.findByIdForUser(
          input.conversationId,
          req.user.id,
        );
        if (!owned) {
          throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation was not found.');
        }
      }

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();

      const abortController = new AbortController();
      const timeoutHandle = setTimeout(() => {
        abortController.abort(new Error('Agent turn timed out'));
      }, deps.timeoutMs);

      res.on('close', () => {
        clearTimeout(timeoutHandle);
        if (!abortController.signal.aborted) {
          abortController.abort(new Error('Client disconnected'));
        }
      });

      try {
        const result = await runAgentTurn({
          conversationStore: deps.conversationStore,
          mcpUrl: deps.mcpUrl,
          model,
          backupModel: deps.resolveBackupModel?.() ?? null,
          user: req.user,
          bearerToken,
          conversationId: input.conversationId,
          message: input.message,
          confirmAction: input.confirmAction,
          maxSteps: deps.maxSteps,
          abortSignal: abortController.signal,
          pricing: deps.pricing,
          now: deps.now,
          mcpClientFactory: deps.mcpClientFactory,
          onEvent: (event) => {
            if (event.type === 'text-delta') {
              writeSseEvent(res, 'text-delta', { text: event.text });
            } else if (event.type === 'tool-call') {
              writeSseEvent(res, 'tool-call', {
                toolName: event.toolName,
                input: event.input,
              });
            } else if (event.type === 'tool-result') {
              writeSseEvent(res, 'tool-result', {
                toolName: event.toolName,
                output: event.output,
                isError: event.isError,
                ...(event.blockedByGate ? { blockedByGate: true } : {}),
              });
            } else if (event.type === 'cart-updated') {
              writeSseEvent(res, 'cart-updated', { cart: event.cart });
            } else if (event.type === 'preview-ready') {
              writeSseEvent(res, 'preview-ready', { preview: event.preview });
            } else if (event.type === 'order-placed') {
              writeSseEvent(res, 'order-placed', { order: event.order });
            } else if (event.type === 'error') {
              writeSseEvent(res, 'error', { code: event.code, message: event.message });
            }
          },
        });

        writeSseEvent(res, 'done', {
          conversationId: result.conversationId,
          pendingPreview: result.pendingPreview,
          usage: result.usage,
        });
      } catch (err: unknown) {
        if (err instanceof AppError) {
          writeSseEvent(res, 'error', { code: err.code, message: err.message });
        } else if (abortController.signal.aborted) {
          writeSseEvent(res, 'error', {
            code: 'AGENT_TIMEOUT',
            message: 'The assistant took too long to respond. Please try again.',
          });
        } else {
          // Never include raw error text that might carry keys or headers.
          const errType = err instanceof Error ? err.name : 'UnknownError';
          console.error(`Chat stream error (${req.method} ${req.path}): ${errType}`);
          writeSseEvent(res, 'error', {
            code: 'AGENT_ERROR',
            message: 'Something went wrong while running the assistant.',
          });
        }
      } finally {
        clearTimeout(timeoutHandle);
        if (!res.writableEnded) {
          res.end();
        }
      }
    },
  );

  return router;
}
