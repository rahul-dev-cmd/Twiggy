import type { Prisma, PrismaClient } from '@prisma/client';
import type {
  ConversationRecord,
  ConversationStateUpdate,
  ConversationStore,
  StoredChatMessage,
} from './conversation.store.js';

function parseStoredMessages(raw: unknown): StoredChatMessage[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: StoredChatMessage[] = [];
  for (const item of raw) {
    if (
      typeof item === 'object' &&
      item !== null &&
      ((item as { role?: unknown }).role === 'user' ||
        (item as { role?: unknown }).role === 'assistant') &&
      typeof (item as { content?: unknown }).content === 'string'
    ) {
      out.push({
        role: (item as { role: 'user' | 'assistant' }).role,
        content: (item as { content: string }).content,
      });
    }
  }
  return out;
}

function toRecord(row: {
  id: string;
  userId: string;
  messagesJson: unknown;
  lastCartMutationAt: Date | null;
  pendingConfirmationId: string | null;
  pendingCartHash: string | null;
  pendingTotalAmount: number | null;
  pendingRequiresHighValue: boolean;
  pendingRequiresOverBudget: boolean;
  pendingHighValueDisclosed: boolean;
  pendingOverBudgetDisclosed: boolean;
  pendingFirstYesAt: Date | null;
  pendingExpiresAt: Date | null;
  pendingCreatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): ConversationRecord {
  return {
    id: row.id,
    userId: row.userId,
    messages: parseStoredMessages(row.messagesJson),
    lastCartMutationAt: row.lastCartMutationAt,
    pendingConfirmationId: row.pendingConfirmationId,
    pendingCartHash: row.pendingCartHash,
    pendingTotalAmount: row.pendingTotalAmount,
    pendingRequiresHighValue: row.pendingRequiresHighValue,
    pendingRequiresOverBudget: row.pendingRequiresOverBudget,
    pendingHighValueDisclosed: row.pendingHighValueDisclosed,
    pendingOverBudgetDisclosed: row.pendingOverBudgetDisclosed,
    pendingFirstYesAt: row.pendingFirstYesAt,
    pendingExpiresAt: row.pendingExpiresAt,
    pendingCreatedAt: row.pendingCreatedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function createPrismaConversationStore(prisma: PrismaClient): ConversationStore {
  return {
    async create(userId: string) {
      const created = await prisma.conversation.create({
        data: { userId, messagesJson: [] },
      });
      return toRecord(created);
    },

    async findByIdForUser(conversationId: string, userId: string) {
      const row = await prisma.conversation.findFirst({
        where: { id: conversationId, userId },
      });
      return row ? toRecord(row) : null;
    },

    async save(conversationId: string, userId: string, update: ConversationStateUpdate) {
      const updated = await prisma.conversation.updateMany({
        where: { id: conversationId, userId },
        data: {
          messagesJson: update.messages as unknown as Prisma.InputJsonValue,
          lastCartMutationAt: update.lastCartMutationAt,
          pendingConfirmationId: update.pendingConfirmationId,
          pendingCartHash: update.pendingCartHash,
          pendingTotalAmount: update.pendingTotalAmount,
          pendingRequiresHighValue: update.pendingRequiresHighValue,
          pendingRequiresOverBudget: update.pendingRequiresOverBudget,
          pendingHighValueDisclosed: update.pendingHighValueDisclosed,
          pendingOverBudgetDisclosed: update.pendingOverBudgetDisclosed,
          pendingFirstYesAt: update.pendingFirstYesAt,
          pendingExpiresAt: update.pendingExpiresAt,
          pendingCreatedAt: update.pendingCreatedAt,
        },
      });
      if (updated.count !== 1) {
        throw new Error('Conversation update failed');
      }
      const row = await prisma.conversation.findFirstOrThrow({
        where: { id: conversationId, userId },
      });
      return toRecord(row);
    },
  };
}
