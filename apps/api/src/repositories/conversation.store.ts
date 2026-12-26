export interface StoredChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ConversationStateUpdate {
  messages: StoredChatMessage[];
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
}

export interface ConversationRecord extends ConversationStateUpdate {
  id: string;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConversationStore {
  create(userId: string): Promise<ConversationRecord>;
  findByIdForUser(conversationId: string, userId: string): Promise<ConversationRecord | null>;
  save(
    conversationId: string,
    userId: string,
    update: ConversationStateUpdate,
  ): Promise<ConversationRecord>;
}
