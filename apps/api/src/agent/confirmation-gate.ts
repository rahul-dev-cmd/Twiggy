import { HIGH_VALUE_THRESHOLD_INR } from '@twiggy/shared';
import type { ConfirmAction, PendingPreviewState } from './types.js';

const EXPLICIT_YES_PHRASES = new Set([
  'yes',
  'yes please',
  'yeah',
  'yep',
  'yup',
  'confirm',
  'confirmed',
  'confirm it',
  'confirm order',
  'confirm the order',
  'go ahead',
  'please go ahead',
  'proceed',
  'place it',
  'place order',
  'place the order',
  'order it',
  'looks good',
  'sounds good',
  'ok',
  'okay',
  'ok confirm',
  'okay confirm',
  'sure',
  'please do',
  'do it',
  'haan',
  'haa',
  'han',
  'ha',
  'haanji',
  'haan ji',
  'haan confirm',
  'kar do',
  'kardo',
  'haan kar do',
  'haan kardo',
  'order kar do',
  'order kardo',
  'confirm kar do',
  'confirm kardo',
  'place kar do',
  'place kardo',
  'theek hai',
  'thik hai',
  'sahi hai',
  'chalo',
  'chalo kar do',
  'bhej do',
]);

const EDIT_OR_NEGATION_WORDS =
  /\b(no|nope|not|dont|don't|never|cancel|stop|wait|hold|maybe|later|nahi|nahin|mat|ruko|but|however|instead|also|actually|except|unless|par|lekin|magar|add|remove|delete|drop|swap|change|replace|make|set|update|increase|decrease|less|more|extra|another|without|plus|aur|hatao|badlo|kam|zyada|ek|two|three|with|and)\b/i;

/**
 * Deterministic check for whether a user message is a pure explicit yes to a pending preview.
 * Rejects questions, negations, and mixed yes+edit replies (e.g. "yes but make it two",
 * "haan, add a coke") because edits change the cart and require a fresh preview.
 */
export function isExplicitYes(rawText: string): boolean {
  const trimmed = rawText.trim();
  if (trimmed.length === 0 || trimmed.includes('?')) {
    return false;
  }

  // Strip surrounding and internal mild punctuation (commas, periods, exclamation marks).
  const normalized = trimmed
    .toLowerCase()
    .replace(/[.,!;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (normalized.length === 0) {
    return false;
  }

  if (EXPLICIT_YES_PHRASES.has(normalized)) {
    return true;
  }

  // Anything not in the pure allowlist or containing edits/negations is rejected.
  if (EDIT_OR_NEGATION_WORDS.test(normalized)) {
    return false;
  }

  return false;
}

export interface GateEvaluationInput {
  pending: PendingPreviewState | null;
  lastCartMutationAt: Date | null;
  modelConfirmationId: string | undefined;
  userMessage: string;
  confirmAction: ConfirmAction | undefined;
  turnStartedAt: Date;
  now: Date;
}

export type GateEvaluationResult =
  | {
      allowed: true;
      confirmHighValue: boolean;
      confirmOverBudget: boolean;
    }
  | {
      allowed: false;
      code: string;
      message: string;
      hint: string;
      recordFirstYes?: boolean;
    };

/**
 * Server-side confirmation gate enforced in code before forwarding `place_order` to MCP.
 * Model-supplied `confirmHighValue` and `confirmOverBudget` arguments are always ignored.
 */
export function evaluatePlaceOrderGate(input: GateEvaluationInput): GateEvaluationResult {
  const {
    pending,
    lastCartMutationAt,
    modelConfirmationId,
    userMessage,
    confirmAction,
    turnStartedAt,
    now,
  } = input;

  if (!pending) {
    return {
      allowed: false,
      code: 'CONFIRMATION_GATE_NO_PREVIEW',
      message: 'Cannot place an order without a pending preview for this conversation.',
      hint: 'Call preview_order first, show the summary to the user, and wait for their explicit yes.',
    };
  }

  if (lastCartMutationAt && pending.createdAt.getTime() < lastCartMutationAt.getTime()) {
    return {
      allowed: false,
      code: 'CONFIRMATION_GATE_CART_CHANGED',
      message: 'The cart changed after the last preview. This preview is no longer valid.',
      hint: 'Call preview_order again, show the updated summary, and wait for a fresh yes.',
    };
  }

  if (pending.expiresAt.getTime() <= now.getTime()) {
    return {
      allowed: false,
      code: 'CONFIRMATION_GATE_EXPIRED',
      message: 'The pending preview has expired.',
      hint: 'Call preview_order again, show the updated summary, and wait for a fresh yes.',
    };
  }

  if (pending.createdAt.getTime() >= turnStartedAt.getTime()) {
    return {
      allowed: false,
      code: 'CONFIRMATION_GATE_AWAITING_USER_YES',
      message:
        'The preview was just created in this turn. Wait for the user to say yes before placing the order.',
      hint: 'Show the cart preview (items, quantities, total, ETA) and ask the user to confirm.',
    };
  }

  if (!modelConfirmationId || modelConfirmationId !== pending.confirmationId) {
    return {
      allowed: false,
      code: 'CONFIRMATION_GATE_MISMATCH',
      message: 'The confirmationId does not match the active preview for this conversation.',
      hint: 'Show the active preview (or call preview_order again) and do not guess confirmation IDs.',
    };
  }

  const userSaidYes =
    isExplicitYes(userMessage) ||
    confirmAction === 'confirm_preview' ||
    confirmAction === 'confirm_high_value';

  if (!userSaidYes) {
    return {
      allowed: false,
      code: 'CONFIRMATION_GATE_EXPLICIT_YES_REQUIRED',
      message: 'The user has not given an explicit yes to the pending preview.',
      hint: 'Ask the user for a clear yes before calling place_order. If they asked for an edit, update the cart and call preview_order again.',
    };
  }

  const needsExtraConfirmation = pending.requiresHighValue || pending.requiresOverBudget;
  if (needsExtraConfirmation) {
    const highValueOk = !pending.requiresHighValue || pending.highValueDisclosed;
    const overBudgetOk = !pending.requiresOverBudget || pending.overBudgetDisclosed;

    if (!highValueOk || !overBudgetOk) {
      return {
        allowed: false,
        code: 'CONFIRMATION_GATE_DISCLOSURE_REQUIRED',
        message: `Order total ₹${pending.totalAmount} must be clearly disclosed as above ₹${HIGH_VALUE_THRESHOLD_INR} / budget before confirming.`,
        hint: 'Clearly state the total and why extra confirmation is needed, then wait for the user.',
      };
    }

    if (!pending.firstYesAt || pending.firstYesAt.getTime() >= turnStartedAt.getTime()) {
      const reasons: string[] = [];
      if (pending.requiresHighValue) reasons.push(`above ₹${HIGH_VALUE_THRESHOLD_INR}`);
      if (pending.requiresOverBudget) reasons.push('above your default budget');
      return {
        allowed: false,
        code: 'SECOND_CONFIRMATION_REQUIRED',
        recordFirstYes: pending.firstYesAt === null,
        message: `This order totals ₹${pending.totalAmount} (${reasons.join(' and ')}). Ask the user for a second explicit yes before placing it.`,
        hint: 'Ask the user to confirm one more time in their next message, then retry place_order.',
      };
    }
  }

  return {
    allowed: true,
    confirmHighValue: pending.requiresHighValue,
    confirmOverBudget: pending.requiresOverBudget,
  };
}

export function buildExtraConfirmationDisclosure(
  totalAmount: number,
  budget: number | null,
  requiresHighValue: boolean,
  requiresOverBudget: boolean,
): string | null {
  const parts: string[] = [];
  if (requiresHighValue) {
    parts.push(`exceeds ₹${HIGH_VALUE_THRESHOLD_INR}`);
  }
  if (requiresOverBudget && budget !== null) {
    parts.push(`exceeds your default budget of ₹${budget}`);
  }
  if (parts.length === 0) {
    return null;
  }
  return `Note: This order total is ₹${totalAmount}, which ${parts.join(' and ')}. It will require two separate confirmations ("yes") before it can be placed.`;
}
