import crypto from 'node:crypto';
import type {
  ConversationRecord,
  ConversationStateUpdate,
  ConversationStore,
} from '../../src/repositories/conversation.store.js';

/**
 * Test-only in-memory ConversationStore mirroring Prisma Conversation constraints:
 * - Strictly scoped by (id, userId)
 * - Stores server-side pending preview and message history
 *
 * Never import this module from production code.
 */
export function createInMemoryConversationStore() {
  const byId = new Map<string, ConversationRecord>();

  function clone(record: ConversationRecord): ConversationRecord {
    return {
      ...record,
      messages: record.messages.map((m) => ({ ...m })),
      lastCartMutationAt: record.lastCartMutationAt ? new Date(record.lastCartMutationAt) : null,
      pendingFirstYesAt: record.pendingFirstYesAt ? new Date(record.pendingFirstYesAt) : null,
      pendingExpiresAt: record.pendingExpiresAt ? new Date(record.pendingExpiresAt) : null,
      pendingCreatedAt: record.pendingCreatedAt ? new Date(record.pendingCreatedAt) : null,
      createdAt: new Date(record.createdAt),
      updatedAt: new Date(record.updatedAt),
    };
  }

  const store: ConversationStore = {
    async create(userId: string) {
      const now = new Date();
      const record: ConversationRecord = {
        id: crypto.randomUUID(),
        userId,
        messages: [],
        lastCartMutationAt: null,
        pendingConfirmationId: null,
        pendingCartHash: null,
        pendingTotalAmount: null,
        pendingRequiresHighValue: false,
        pendingRequiresOverBudget: false,
        pendingHighValueDisclosed: false,
        pendingOverBudgetDisclosed: false,
        pendingFirstYesAt: null,
        pendingExpiresAt: null,
        pendingCreatedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      byId.set(record.id, record);
      return clone(record);
    },

    async findByIdForUser(conversationId: string, userId: string) {
      const record = byId.get(conversationId);
      if (!record || record.userId !== userId) {
        return null;
      }
      return clone(record);
    },

    async save(conversationId: string, userId: string, update: ConversationStateUpdate) {
      const record = byId.get(conversationId);
      if (!record || record.userId !== userId) {
        throw new Error('Conversation not found');
      }
      const next: ConversationRecord = {
        ...record,
        ...update,
        messages: update.messages.map((m) => ({ ...m })),
        lastCartMutationAt: update.lastCartMutationAt ? new Date(update.lastCartMutationAt) : null,
        pendingFirstYesAt: update.pendingFirstYesAt ? new Date(update.pendingFirstYesAt) : null,
        pendingExpiresAt: update.pendingExpiresAt ? new Date(update.pendingExpiresAt) : null,
        pendingCreatedAt: update.pendingCreatedAt ? new Date(update.pendingCreatedAt) : null,
        updatedAt: new Date(),
      };
      byId.set(conversationId, next);
      return clone(next);
    },
  };

  return {
    store,
    inspect: (id: string) => {
      const r = byId.get(id);
      return r ? clone(r) : null;
    },
  };
}
