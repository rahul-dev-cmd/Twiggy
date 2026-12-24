-- Safe migration: defaults ensure any existing OrderConfirmation rows remain valid.
ALTER TABLE "OrderConfirmation"
ADD COLUMN "cartHash" TEXT NOT NULL DEFAULT '',
ADD COLUMN "requiresOverBudgetConfirm" BOOLEAN NOT NULL DEFAULT false;
