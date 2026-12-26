export type ConfirmAction = 'confirm_preview' | 'confirm_high_value';

export interface PendingPreviewState {
  confirmationId: string;
  cartHash: string;
  totalAmount: number;
  requiresHighValue: boolean;
  requiresOverBudget: boolean;
  highValueDisclosed: boolean;
  overBudgetDisclosed: boolean;
  firstYesAt: Date | null;
  expiresAt: Date;
  createdAt: Date;
}

export interface PendingPreviewDto {
  confirmationId: string;
  totalAmount: number;
  requiresHighValue: boolean;
  requiresOverBudget: boolean;
  awaitingSecondYes: boolean;
  expiresAt: string;
}

export interface ToolTraceEntry {
  toolName: string;
  input: Record<string, unknown>;
  output: unknown;
  isError: boolean;
  durationMs: number;
  blockedByGate?: boolean;
}

export interface AgentTurnUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  costUsd: number | null;
  costEstimated: boolean;
  latencyMs: number;
}

export type AgentEvent =
  | { type: 'text-delta'; text: string }
  | { type: 'tool-call'; toolName: string; input: Record<string, unknown> }
  | {
      type: 'tool-result';
      toolName: string;
      output: unknown;
      isError: boolean;
      blockedByGate?: boolean;
    }
  | { type: 'cart-updated'; cart: unknown }
  | { type: 'preview-ready'; preview: unknown }
  | { type: 'order-placed'; order: unknown }
  | { type: 'error'; code: string; message: string };

export interface RunAgentTurnResult {
  conversationId: string;
  reply: string;
  toolTrace: ToolTraceEntry[];
  pendingPreview: PendingPreviewDto | null;
  usage: AgentTurnUsage;
}
