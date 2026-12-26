import {
  AddCartItemSchema,
  ApplyCartItemChangeSchema,
  UpdateCartItemSchema,
  type PublicUser,
  type VegType,
} from '@twiggy/shared';
import { AppError } from '../errors.js';
import type { CartWithDetailsRow, CommerceStore } from '../repositories/commerce.store.js';
import { computeOrderEtaMinutes, computeTravelMinutes } from './eta.js';
import {
  assertCartLineCount,
  assertDishSafeForUser,
  assertLineQuantity,
  assertRestaurantOpen,
  assertSingleRestaurantCart,
  evaluateDishSafety,
  type UnsafeReason,
} from './guardrails.js';

export type CartMutationAction = 'added' | 'updated' | 'removed';

export interface CartItemDto {
  dishId: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  prepMinutes: number;
  safe: boolean;
  unsafeReasons: UnsafeReason[];
}

export interface CartDto {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    untrustedDescription: string;
    isOpen: boolean;
    closed: boolean;
  } | null;
  items: CartItemDto[];
  totalAmount: number;
  etaMinutes: number | null;
  canOrder: boolean;
  warnings: string[];
  lastAction?: CartMutationAction;
}

/** Recomputes totals from DB prices and re-validates every item against current profile and open status. */
export function buildValidatedCartDto(
  user: PublicUser,
  cart: CartWithDetailsRow | null,
  lastAction?: CartMutationAction,
): CartDto {
  if (!cart || !cart.restaurant || cart.items.length === 0) {
    return {
      restaurant: null,
      items: [],
      totalAmount: 0,
      etaMinutes: null,
      canOrder: false,
      warnings: [],
      ...(lastAction ? { lastAction } : {}),
    };
  }

  const restaurant = cart.restaurant;
  const warnings: string[] = [];
  if (!restaurant.isOpen) {
    warnings.push(`"${restaurant.name}" is currently closed and cannot accept orders.`);
  }

  const items: CartItemDto[] = cart.items.map((item) => {
    const safety = evaluateDishSafety(user, {
      id: item.dish.id,
      name: item.dish.name,
      vegType: item.dish.vegType,
      jainFriendly: item.dish.jainFriendly,
      allergens: item.dish.allergens,
      untrustedDescription: restaurant.description,
    });
    if (!safety.safe) {
      warnings.push(...safety.unsafeReasons.map((reason) => reason.message));
    }

    return {
      dishId: item.dish.id,
      name: item.dish.name,
      vegType: item.dish.vegType,
      jainFriendly: item.dish.jainFriendly,
      spiceLevel: item.dish.spiceLevel,
      allergens: [...item.dish.allergens],
      unitPrice: item.dish.price,
      quantity: item.quantity,
      lineTotal: item.dish.price * item.quantity,
      prepMinutes: item.dish.prepMinutes,
      safe: safety.safe,
      unsafeReasons: safety.unsafeReasons,
    };
  });

  const totalAmount = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const travelMinutes = computeTravelMinutes(
    { lat: user.lat, lng: user.lng },
    { lat: restaurant.lat, lng: restaurant.lng },
  );
  const etaMinutes = computeOrderEtaMinutes(
    items.map((item) => item.prepMinutes),
    travelMinutes,
  );
  const canOrder = restaurant.isOpen && items.every((item) => item.safe);

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      untrustedDescription: restaurant.description,
      isOpen: restaurant.isOpen,
      closed: !restaurant.isOpen,
    },
    items,
    totalAmount,
    etaMinutes,
    canOrder,
    warnings,
    ...(lastAction ? { lastAction } : {}),
  };
}

export class CartService {
  private readonly store: CommerceStore;

  constructor(store: CommerceStore) {
    this.store = store;
  }

  async getCart(user: PublicUser): Promise<CartDto> {
    const cart = await this.store.findCartByUserId(user.id);
    return buildValidatedCartDto(user, cart);
  }

  /**
   * Single cart mutation entry point used by both REST and MCP `add_to_cart`:
   * - mode "add" (default): adds `quantity` (1..10) to the existing line.
   * - mode "set": sets line quantity to `quantity` (1..10), or removes the line when `quantity === 0`.
   * Guardrails (open restaurant, allergen, diet, single restaurant, limits) apply on every add/set.
   */
  async applyItemChange(user: PublicUser, rawInput: unknown): Promise<CartDto> {
    const input = ApplyCartItemChangeSchema.parse(rawInput);

    if (input.mode === 'set' && input.quantity === 0) {
      const removed = await this.store.runInTransaction(async (tx) => {
        const result = await tx.removeCartItem(user.id, input.dishId);
        if (!result) {
          throw new AppError(
            404,
            'CART_ITEM_NOT_FOUND',
            `Dish "${input.dishId}" is not in your cart.`,
          );
        }
        return result;
      });
      return buildValidatedCartDto(user, removed, 'removed');
    }

    const { updated, action } = await this.store.runInTransaction(async (tx) => {
      const dish = await tx.findDishWithRestaurantById(input.dishId);
      if (!dish) {
        throw new AppError(404, 'DISH_NOT_FOUND', `Dish "${input.dishId}" was not found.`);
      }

      assertRestaurantOpen({
        id: dish.restaurant.id,
        name: dish.restaurant.name,
        isOpen: dish.restaurant.isOpen,
        untrustedDescription: dish.restaurant.description,
      });

      assertDishSafeForUser(user, {
        id: dish.id,
        name: dish.name,
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
        allergens: dish.allergens,
        untrustedDescription: dish.restaurant.description,
      });

      const currentCart = await tx.findCartByUserId(user.id);
      const hasExistingItems = (currentCart?.items.length ?? 0) > 0;
      const currentRestaurant = hasExistingItems ? (currentCart?.restaurant ?? null) : null;

      assertSingleRestaurantCart(currentRestaurant, {
        id: dish.restaurant.id,
        name: dish.restaurant.name,
      });

      const existingItem = currentCart?.items.find((item) => item.dishId === dish.id);
      const nextQuantity =
        input.mode === 'set' ? input.quantity : (existingItem?.quantity ?? 0) + input.quantity;
      assertLineQuantity(nextQuantity, dish.name);

      const nextLineCount = (currentCart?.items.length ?? 0) + (existingItem ? 0 : 1);
      assertCartLineCount(nextLineCount);

      const nextCart = await tx.upsertCartItem(user.id, dish.restaurant.id, dish.id, nextQuantity);
      const mutationAction: CartMutationAction =
        input.mode === 'set' && existingItem ? 'updated' : 'added';
      return { updated: nextCart, action: mutationAction };
    });

    return buildValidatedCartDto(user, updated, action);
  }

  async addItem(user: PublicUser, rawInput: unknown): Promise<CartDto> {
    const input = AddCartItemSchema.parse(rawInput);
    return this.applyItemChange(user, { ...input, mode: 'add' });
  }

  async updateItemQuantity(user: PublicUser, dishId: string, rawInput: unknown): Promise<CartDto> {
    const input = UpdateCartItemSchema.parse(rawInput);

    const updated = await this.store.runInTransaction(async (tx) => {
      const cart = await tx.findCartByUserId(user.id);
      const existing = cart?.items.find((item) => item.dishId === dishId);
      if (!cart || !cart.restaurant || !existing) {
        throw new AppError(404, 'CART_ITEM_NOT_FOUND', `Dish "${dishId}" is not in your cart.`);
      }

      assertRestaurantOpen({
        id: cart.restaurant.id,
        name: cart.restaurant.name,
        isOpen: cart.restaurant.isOpen,
        untrustedDescription: cart.restaurant.description,
      });

      assertDishSafeForUser(user, {
        id: existing.dish.id,
        name: existing.dish.name,
        vegType: existing.dish.vegType,
        jainFriendly: existing.dish.jainFriendly,
        allergens: existing.dish.allergens,
        untrustedDescription: cart.restaurant.description,
      });

      assertLineQuantity(input.quantity, existing.dish.name);
      return tx.upsertCartItem(user.id, cart.restaurant.id, dishId, input.quantity);
    });

    return buildValidatedCartDto(user, updated, 'updated');
  }

  async removeItem(user: PublicUser, dishId: string): Promise<CartDto> {
    const updated = await this.store.runInTransaction(async (tx) => {
      const result = await tx.removeCartItem(user.id, dishId);
      if (!result) {
        throw new AppError(404, 'CART_ITEM_NOT_FOUND', `Dish "${dishId}" is not in your cart.`);
      }
      return result;
    });

    return buildValidatedCartDto(user, updated, 'removed');
  }

  async clearCart(user: PublicUser): Promise<CartDto> {
    await this.store.clearCart(user.id);
    return buildValidatedCartDto(user, null);
  }
}
