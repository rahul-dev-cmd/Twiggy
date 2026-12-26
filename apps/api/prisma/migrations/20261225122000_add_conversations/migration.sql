-- Additive migration: creates server-side Conversation state table for Genie agent.
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "messagesJson" JSONB NOT NULL DEFAULT '[]',
    "lastCartMutationAt" TIMESTAMP(3),
    "pendingConfirmationId" TEXT,
    "pendingCartHash" TEXT,
    "pendingTotalAmount" INTEGER,
    "pendingRequiresHighValue" BOOLEAN NOT NULL DEFAULT false,
    "pendingRequiresOverBudget" BOOLEAN NOT NULL DEFAULT false,
    "pendingHighValueDisclosed" BOOLEAN NOT NULL DEFAULT false,
    "pendingOverBudgetDisclosed" BOOLEAN NOT NULL DEFAULT false,
    "pendingFirstYesAt" TIMESTAMP(3),
    "pendingExpiresAt" TIMESTAMP(3),
    "pendingCreatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Conversation_userId_updatedAt_idx" ON "Conversation"("userId", "updatedAt");

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
