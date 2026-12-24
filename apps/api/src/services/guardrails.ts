import crypto from 'node:crypto';
import {
  HIGH_VALUE_THRESHOLD_INR,
  MAX_CART_LINES,
  MAX_ITEM_QUANTITY,
  MIN_ITEM_QUANTITY,
  type Allergen,
  type Diet,
  type VegType,
} from '@twiggy/shared';
import { AppError } from '../errors.js';

export interface GuardrailProfile {
  diet: Diet;
  allergens: readonly Allergen[];
  defaultBudget?: number | null;
}

export interface GuardrailDish {
  id: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: readonly string[];
  /** Untrusted free text is carried only for tests/display and never consulted by safety rules. */
  untrustedDescription?: string;
}

export interface GuardrailRestaurant {
  id: string;
  name: string;
  isOpen: boolean;
  /** Untrusted free text is never consulted by safety rules. */
  untrustedDescription?: string;
}

export interface UnsafeReason {
  code: 'ALLERGEN_CONFLICT' | 'DIET_CONFLICT';
  message: string;
  allergens?: string[];
}

export interface DishSafetyResult {
  safe: boolean;
  unsafeReasons: UnsafeReason[];
}

/**
 * Exact diet compatibility rules matched to the dataset's `veg_type` ("veg" | "egg" | "nonveg")
 * and `jain_friendly` (boolean) columns:
 * - veg:        allows only veg_type === "veg" (blocks "egg" and "nonveg").
 * - jain:       allows only veg_type === "veg" AND jain_friendly === true.
 * - eggetarian: allows veg_type === "veg" or "egg" (blocks "nonveg" meat/fish).
 * - nonveg:     allows "veg", "egg", and "nonveg".
 */
export function isDishAllowedForDiet(
  diet: Diet,
  dish: Pick<GuardrailDish, 'vegType' | 'jainFriendly'>,
): boolean {
  switch (diet) {
    case 'veg':
      return dish.vegType === 'veg';
    case 'jain':
      return dish.vegType === 'veg' && dish.jainFriendly;
    case 'eggetarian':
      return dish.vegType === 'veg' || dish.vegType === 'egg';
    case 'nonveg':
      return true;
  }
}

function getDietConflictMessage(diet: Diet, dish: Pick<GuardrailDish, 'name' | 'vegType'>): string {
  if (diet === 'jain') {
    return `"${dish.name}" is not marked Jain-friendly for your Jain diet.`;
  }
  if (diet === 'veg') {
    return `"${dish.name}" is ${dish.vegType} and conflicts with your vegetarian diet.`;
  }
  return `"${dish.name}" is non-veg and conflicts with your eggetarian diet.`;
}

/**
 * Pure safety evaluator using ONLY structured dataset fields (`allergens`, `vegType`,
 * `jainFriendly`). Dish names and any untrusted descriptions are never used to infer safety.
 */
export function evaluateDishSafety(
  profile: GuardrailProfile,
  dish: GuardrailDish,
): DishSafetyResult {
  const unsafeReasons: UnsafeReason[] = [];

  const userAllergens = new Set(profile.allergens.map((item) => item.trim().toLowerCase()));
  const conflictingAllergens = [
    ...new Set(
      dish.allergens
        .map((item) => item.trim().toLowerCase())
        .filter((item) => userAllergens.has(item)),
    ),
  ].sort();

  if (conflictingAllergens.length > 0) {
    unsafeReasons.push({
      code: 'ALLERGEN_CONFLICT',
      message: `"${dish.name}" contains your allergen(s): ${conflictingAllergens.join(', ')}.`,
      allergens: conflictingAllergens,
    });
  }

  if (!isDishAllowedForDiet(profile.diet, dish)) {
    unsafeReasons.push({
      code: 'DIET_CONFLICT',
      message: getDietConflictMessage(profile.diet, dish),
    });
  }

  return {
    safe: unsafeReasons.length === 0,
    unsafeReasons,
  };
}

/** Throws a structured refusal if the dish violates allergen or diet rules. */
export function assertDishSafeForUser(profile: GuardrailProfile, dish: GuardrailDish): void {
  const result = evaluateDishSafety(profile, dish);
  if (result.safe) {
    return;
  }

  const allergenReason = result.unsafeReasons.find((r) => r.code === 'ALLERGEN_CONFLICT');
  if (allergenReason) {
    throw new AppError(422, 'ALLERGEN_CONFLICT', allergenReason.message, {
      dishId: dish.id,
      dishName: dish.name,
      allergens: allergenReason.allergens ?? [],
    });
  }

  const dietReason = result.unsafeReasons[0]!;
  throw new AppError(422, 'DIET_CONFLICT', dietReason.message, {
    dishId: dish.id,
    dishName: dish.name,
    diet: profile.diet,
    vegType: dish.vegType,
    jainFriendly: dish.jainFriendly,
  });
}

export function assertRestaurantOpen(restaurant: GuardrailRestaurant): void {
  if (!restaurant.isOpen) {
    throw new AppError(
      409,
      'RESTAURANT_CLOSED',
      `"${restaurant.name}" is currently closed and cannot accept orders.`,
      { restaurantId: restaurant.id, restaurantName: restaurant.name },
    );
  }
}

/** Enforces one restaurant per cart without clearing the existing cart. */
export function assertSingleRestaurantCart(
  currentRestaurant: Pick<GuardrailRestaurant, 'id' | 'name'> | null,
  targetRestaurant: Pick<GuardrailRestaurant, 'id' | 'name'>,
): void {
  if (currentRestaurant && currentRestaurant.id !== targetRestaurant.id) {
    throw new AppError(
      409,
      'CART_RESTAURANT_MISMATCH',
      `Your cart already has items from "${currentRestaurant.name}". Clear your cart before adding items from "${targetRestaurant.name}".`,
      {
        currentRestaurantId: currentRestaurant.id,
        currentRestaurantName: currentRestaurant.name,
        requestedRestaurantId: targetRestaurant.id,
        requestedRestaurantName: targetRestaurant.name,
      },
    );
  }
}

export function assertLineQuantity(quantity: number, dishName?: string): void {
  if (!Number.isInteger(quantity) || quantity < MIN_ITEM_QUANTITY || quantity > MAX_ITEM_QUANTITY) {
    const subject = dishName ? ` for "${dishName}"` : '';
    throw new AppError(
      400,
      'QUANTITY_LIMIT',
      `Quantity${subject} must be a whole number between ${MIN_ITEM_QUANTITY} and ${MAX_ITEM_QUANTITY}.`,
      { quantity, min: MIN_ITEM_QUANTITY, max: MAX_ITEM_QUANTITY },
    );
  }
}

export function assertCartLineCount(lineCount: number): void {
  if (lineCount > MAX_CART_LINES) {
    throw new AppError(
      400,
      'CART_LINE_LIMIT',
      `Cart cannot contain more than ${MAX_CART_LINES} different dishes.`,
      { lineCount, maxLines: MAX_CART_LINES },
    );
  }
}

export interface CartHashPayload {
  restaurantId: string;
  items: Array<{
    dishId: string;
    quantity: number;
    unitPrice: number;
  }>;
  totalAmount: number;
}

/** Produces a deterministic SHA-256 hash of cart contents and total computed from DB prices. */
export function computeCartHash(payload: CartHashPayload): string {
  const canonical = {
    restaurantId: payload.restaurantId,
    items: [...payload.items]
      .sort((a, b) => a.dishId.localeCompare(b.dishId))
      .map((item) => ({
        dishId: item.dishId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
    totalAmount: payload.totalAmount,
  };
  return crypto.createHash('sha256').update(JSON.stringify(canonical), 'utf8').digest('hex');
}

export interface OrderThresholdCheck {
  requiresHighValueConfirm: boolean;
  exceedsBudget: boolean;
  requiresOverBudgetConfirm: boolean;
  budget: number | null;
}

/**
 * Design note on `defaultBudget`:
 * Unlike allergen and diet rules (hard safety blocks), a user's `defaultBudget` is a soft
 * spending guardrail. Preview returns `exceedsBudget: true` alongside `budget`, and placing an
 * order above `defaultBudget` requires explicit `confirmOverBudget: true` from the user.
 * High-value orders (> ₹2,000) always require `confirmHighValue: true` regardless of budget.
 * The server never sets either flag automatically.
 */
export function evaluateOrderThresholds(
  totalAmount: number,
  defaultBudget: number | null | undefined,
): OrderThresholdCheck {
  const budget = defaultBudget ?? null;
  const requiresHighValueConfirm = totalAmount > HIGH_VALUE_THRESHOLD_INR;
  const exceedsBudget = budget !== null && totalAmount > budget;
  return {
    requiresHighValueConfirm,
    exceedsBudget,
    requiresOverBudgetConfirm: exceedsBudget,
    budget,
  };
}

export interface ConfirmationFlags {
  confirmHighValue: boolean;
  confirmOverBudget: boolean;
}

export function assertOrderConfirmations(
  totalAmount: number,
  defaultBudget: number | null | undefined,
  flags: ConfirmationFlags,
): void {
  const check = evaluateOrderThresholds(totalAmount, defaultBudget);

  if (check.requiresHighValueConfirm && !flags.confirmHighValue) {
    throw new AppError(
      409,
      'HIGH_VALUE_CONFIRMATION_REQUIRED',
      `This order total (₹${totalAmount}) exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Ask the user for a second confirmation before placing it with confirmHighValue=true.`,
      {
        totalAmount,
        threshold: HIGH_VALUE_THRESHOLD_INR,
        requiresHighValueConfirm: true,
        requiresOverBudgetConfirm: check.requiresOverBudgetConfirm,
        budget: check.budget,
      },
    );
  }

  if (check.requiresOverBudgetConfirm && !flags.confirmOverBudget) {
    throw new AppError(
      409,
      'OVER_BUDGET_CONFIRMATION_REQUIRED',
      `This order total (₹${totalAmount}) exceeds the user's budget (₹${check.budget}). Ask the user to confirm before placing it with confirmOverBudget=true.`,
      {
        totalAmount,
        budget: check.budget,
        exceedsBudget: true,
        requiresOverBudgetConfirm: true,
      },
    );
  }
}
