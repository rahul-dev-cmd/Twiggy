import {
  CancelOrderSchema,
  OrderListQuerySchema,
  PlaceOrderSchema,
  type OrderStatus,
  type PublicUser,
} from '@twiggy/shared';
import { AppError, isPrismaUniqueViolation } from '../errors.js';
import type {
  CartWithDetailsRow,
  CommerceStore,
  CommerceTx,
  OrderWithDetailsRow,
} from '../repositories/commerce.store.js';
import { computeOrderEtaMinutes, computeTravelMinutes } from './eta.js';
import {
  assertCartLineCount,
  assertDishSafeForUser,
  assertLineQuantity,
  assertOrderConfirmations,
  assertRestaurantOpen,
  computeCartHash,
  evaluateOrderThresholds,
  type GuardrailProfile,
} from './guardrails.js';
import {
  getPendingStageTransitions,
  isOrderCancellable,
  type StageDurationsSec,
} from './order-lifecycle.js';
import { toPublicUser } from './user-projection.js';

export interface OrderPreviewItemDto {
  dishId: string;
  dishName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  prepMinutes: number;
}

export interface OrderPreviewDto {
  confirmationId: string;
  expiresAt: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    untrustedDescription: string;
  };
  items: OrderPreviewItemDto[];
  totalAmount: number;
  etaMinutes: number;
  deliveryAddress: string;
  budget: number | null;
  exceedsBudget: boolean;
  requiresOverBudgetConfirm: boolean;
  requiresHighValueConfirm: boolean;
}

export interface OrderDto {
  id: string;
  status: OrderStatus;
  canCancel: boolean;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    untrustedDescription: string;
  };
  totalAmount: number;
  deliveryAddress: string;
  etaMinutes: number;
  cancelledReason: string | null;
  createdAt: string;
  updatedAt: string;
  items: Array<{
    dishId: string;
    dishName: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
  events: Array<{
    status: OrderStatus;
    note: string | null;
    createdAt: string;
  }>;
}

export interface OrderListDto {
  orders: OrderDto[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface OrderServiceOptions {
  confirmationTtlMinutes: number;
  stageDurations: StageDurationsSec;
  now?: () => Date;
}

function resolveDeliveryAddress(user: { address: string; city: string }): string {
  const trimmed = user.address.trim();
  return trimmed.length > 0 ? trimmed : `City centre, ${user.city}`;
}

function validateAndSummarizeCart(
  profile: GuardrailProfile & { lat: number; lng: number; address: string; city: string },
  cart: CartWithDetailsRow | null,
) {
  if (!cart || !cart.restaurant || cart.items.length === 0) {
    throw new AppError(400, 'EMPTY_CART', 'Your cart is empty.');
  }

  const restaurant = cart.restaurant;
  assertRestaurantOpen({
    id: restaurant.id,
    name: restaurant.name,
    isOpen: restaurant.isOpen,
    untrustedDescription: restaurant.description,
  });

  assertCartLineCount(cart.items.length);

  const items: OrderPreviewItemDto[] = cart.items.map((item) => {
    assertLineQuantity(item.quantity, item.dish.name);
    assertDishSafeForUser(profile, {
      id: item.dish.id,
      name: item.dish.name,
      vegType: item.dish.vegType,
      jainFriendly: item.dish.jainFriendly,
      allergens: item.dish.allergens,
      untrustedDescription: restaurant.description,
    });

    return {
      dishId: item.dish.id,
      dishName: item.dish.name,
      unitPrice: item.dish.price,
      quantity: item.quantity,
      lineTotal: item.dish.price * item.quantity,
      prepMinutes: item.dish.prepMinutes,
    };
  });

  const totalAmount = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const travelMinutes = computeTravelMinutes(
    { lat: profile.lat, lng: profile.lng },
    { lat: restaurant.lat, lng: restaurant.lng },
  );
  const etaMinutes = computeOrderEtaMinutes(
    items.map((item) => item.prepMinutes),
    travelMinutes,
  );
  const cartHash = computeCartHash({
    restaurantId: restaurant.id,
    items: items.map((item) => ({
      dishId: item.dishId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    })),
    totalAmount,
  });
  const deliveryAddress = resolveDeliveryAddress(profile);

  return { restaurant, items, totalAmount, etaMinutes, cartHash, deliveryAddress };
}

function toOrderDto(order: OrderWithDetailsRow): OrderDto {
  return {
    id: order.id,
    status: order.status,
    canCancel: isOrderCancellable(order.status),
    restaurant: {
      id: order.restaurant.id,
      name: order.restaurant.name,
      city: order.restaurant.city,
      cuisine: order.restaurant.cuisine,
      untrustedDescription: order.restaurant.description,
    },
    totalAmount: order.totalAmount,
    deliveryAddress: order.deliveryAddress,
    etaMinutes: order.etaMinutes,
    cancelledReason: order.cancelledReason,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    items: order.items.map((item) => ({
      dishId: item.dishId,
      dishName: item.dishName,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      lineTotal: item.unitPrice * item.quantity,
    })),
    events: order.events.map((event) => ({
      status: event.status,
      note: event.note,
      createdAt: event.createdAt.toISOString(),
    })),
  };
}

export class OrderService {
  private readonly store: CommerceStore;
  private readonly confirmationTtlMs: number;
  private readonly stageDurations: StageDurationsSec;
  private readonly now: () => Date;

  constructor(store: CommerceStore, options: OrderServiceOptions) {
    this.store = store;
    this.confirmationTtlMs = options.confirmationTtlMinutes * 60 * 1000;
    this.stageDurations = options.stageDurations;
    this.now = options.now ?? (() => new Date());
  }

  private async syncOrderLifecycleInTx(
    tx: CommerceTx,
    order: OrderWithDetailsRow,
    currentTime: Date,
  ): Promise<OrderWithDetailsRow> {
    const transitions = getPendingStageTransitions(
      order.status,
      order.createdAt,
      currentTime,
      this.stageDurations,
    );
    if (transitions.length === 0) {
      return order;
    }

    const finalStage = transitions[transitions.length - 1]!.status;
    await tx.advanceOrderStatus(
      order.id,
      order.userId,
      order.status,
      finalStage,
      transitions.map((t) => ({
        status: t.status,
        note: t.note,
        createdAt: t.at,
      })),
    );

    const refreshed = await tx.findOrderByIdForUser(order.id, order.userId);
    return refreshed ?? order;
  }

  async previewOrder(user: PublicUser): Promise<OrderPreviewDto> {
    const currentTime = this.now();
    const cart = await this.store.findCartByUserId(user.id);
    const summary = validateAndSummarizeCart(user, cart);
    const thresholds = evaluateOrderThresholds(summary.totalAmount, user.defaultBudget);

    // Idempotent preview: reuse an unexpired, unused confirmation for the same cart & flags.
    const existing = await this.store.findActiveConfirmationByUserAndHash(
      user.id,
      summary.cartHash,
      summary.totalAmount,
      currentTime,
    );
    const confirmation =
      existing &&
      existing.requiresHighValueConfirm === thresholds.requiresHighValueConfirm &&
      existing.requiresOverBudgetConfirm === thresholds.requiresOverBudgetConfirm
        ? existing
        : await this.store.createConfirmation({
            userId: user.id,
            cartSnapshotJson: {
              restaurantId: summary.restaurant.id,
              restaurantName: summary.restaurant.name,
              items: summary.items,
              totalAmount: summary.totalAmount,
              etaMinutes: summary.etaMinutes,
              deliveryAddress: summary.deliveryAddress,
            },
            cartHash: summary.cartHash,
            totalAmount: summary.totalAmount,
            requiresHighValueConfirm: thresholds.requiresHighValueConfirm,
            requiresOverBudgetConfirm: thresholds.requiresOverBudgetConfirm,
            expiresAt: new Date(currentTime.getTime() + this.confirmationTtlMs),
          });

    return {
      confirmationId: confirmation.id,
      expiresAt: confirmation.expiresAt.toISOString(),
      restaurant: {
        id: summary.restaurant.id,
        name: summary.restaurant.name,
        city: summary.restaurant.city,
        cuisine: summary.restaurant.cuisine,
        untrustedDescription: summary.restaurant.description,
      },
      items: summary.items,
      totalAmount: summary.totalAmount,
      etaMinutes: summary.etaMinutes,
      deliveryAddress: summary.deliveryAddress,
      budget: thresholds.budget,
      exceedsBudget: thresholds.exceedsBudget,
      requiresOverBudgetConfirm: thresholds.requiresOverBudgetConfirm,
      requiresHighValueConfirm: thresholds.requiresHighValueConfirm,
    };
  }

  async placeOrder(user: PublicUser, rawInput: unknown): Promise<OrderDto> {
    const input = PlaceOrderSchema.parse(rawInput);
    const currentTime = this.now();

    try {
      const created = await this.store.runInTransaction(async (tx) => {
        const confirmation = await tx.findConfirmationById(input.confirmationId);
        // Hide whether another user's confirmation exists.
        if (!confirmation || confirmation.userId !== user.id) {
          throw new AppError(
            404,
            'CONFIRMATION_NOT_FOUND',
            'Order confirmation was not found. Please preview your order first.',
          );
        }

        if (confirmation.consumedAt !== null) {
          throw new AppError(
            409,
            'CONFIRMATION_USED',
            'This confirmation has already been used. Please preview your order again.',
          );
        }

        if (confirmation.expiresAt.getTime() <= currentTime.getTime()) {
          throw new AppError(
            409,
            'CONFIRMATION_EXPIRED',
            'This confirmation has expired. Please preview your order again.',
          );
        }

        // Re-read the latest profile and cart inside the same transaction so changes made
        // between preview and place (allergens, diet, budget, open status, prices) are enforced.
        const freshUserRow = await tx.findUserProfileById(user.id);
        if (!freshUserRow) {
          throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
        }
        const freshUser = toPublicUser(freshUserRow);
        const freshCart = await tx.findCartByUserId(user.id);
        if (!freshCart || !freshCart.restaurant || freshCart.items.length === 0) {
          // A concurrent winner may have already consumed this confirmation and cleared the cart.
          const latestConfirmation = await tx.findConfirmationById(input.confirmationId);
          if (latestConfirmation && latestConfirmation.consumedAt !== null) {
            throw new AppError(
              409,
              'CONFIRMATION_USED',
              'This confirmation has already been used. Please preview your order again.',
            );
          }
          throw new AppError(400, 'EMPTY_CART', 'Your cart is empty.');
        }
        const summary = validateAndSummarizeCart(freshUser, freshCart);

        if (
          summary.cartHash !== confirmation.cartHash ||
          summary.totalAmount !== confirmation.totalAmount
        ) {
          throw new AppError(
            409,
            'CART_CHANGED',
            'Your cart or prices changed since the preview. Please preview your order again.',
          );
        }

        // Flags come strictly from caller input — the server never sets them automatically.
        assertOrderConfirmations(summary.totalAmount, freshUser.defaultBudget, {
          confirmHighValue: input.confirmHighValue,
          confirmOverBudget: input.confirmOverBudget,
        });

        // Atomic compare-and-swap consume prevents double submits from creating two orders.
        const consumed = await tx.consumeConfirmation(confirmation.id, user.id, currentTime);
        if (!consumed) {
          throw new AppError(
            409,
            'CONFIRMATION_USED',
            'This confirmation has already been used. Please preview your order again.',
          );
        }

        const order = await tx.createOrder({
          userId: user.id,
          restaurantId: summary.restaurant.id,
          confirmationId: confirmation.id,
          totalAmount: summary.totalAmount,
          deliveryAddress: summary.deliveryAddress,
          etaMinutes: summary.etaMinutes,
          createdAt: currentTime,
          items: summary.items.map((item) => ({
            dishId: item.dishId,
            dishName: item.dishName,
            unitPrice: item.unitPrice,
            quantity: item.quantity,
          })),
        });

        await tx.clearCart(user.id);
        return order;
      });

      return toOrderDto(created);
    } catch (err: unknown) {
      if (isPrismaUniqueViolation(err)) {
        throw new AppError(
          409,
          'CONFIRMATION_USED',
          'This confirmation has already been used. Please preview your order again.',
        );
      }
      throw err;
    }
  }

  async listOrders(user: PublicUser, rawQuery: unknown): Promise<OrderListDto> {
    const query = OrderListQuerySchema.parse(rawQuery);
    const { orders, total } = await this.store.listOrdersForUser(user.id, query.page, query.limit);
    const currentTime = this.now();

    const syncedOrders: OrderDto[] = [];
    for (const order of orders) {
      const transitions = getPendingStageTransitions(
        order.status,
        order.createdAt,
        currentTime,
        this.stageDurations,
      );
      if (transitions.length === 0) {
        syncedOrders.push(toOrderDto(order));
        continue;
      }

      const refreshed = await this.store.runInTransaction((tx) =>
        this.syncOrderLifecycleInTx(tx, order, currentTime),
      );
      syncedOrders.push(toOrderDto(refreshed));
    }

    return {
      orders: syncedOrders,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async getOrderById(user: PublicUser, orderId: string): Promise<OrderDto> {
    const currentTime = this.now();
    const order = await this.store.runInTransaction(async (tx) => {
      const existing = await tx.findOrderByIdForUser(orderId, user.id);
      if (!existing) {
        throw new AppError(404, 'ORDER_NOT_FOUND', `Order "${orderId}" was not found.`);
      }
      return this.syncOrderLifecycleInTx(tx, existing, currentTime);
    });

    return toOrderDto(order);
  }

  async cancelOrder(user: PublicUser, orderId: string, rawInput: unknown): Promise<OrderDto> {
    const input = CancelOrderSchema.parse(rawInput ?? {});
    const currentTime = this.now();

    const order = await this.store.runInTransaction(async (tx) => {
      const existing = await tx.findOrderByIdForUser(orderId, user.id);
      if (!existing) {
        throw new AppError(404, 'ORDER_NOT_FOUND', `Order "${orderId}" was not found.`);
      }

      const synced = await this.syncOrderLifecycleInTx(tx, existing, currentTime);
      if (synced.status === 'CANCELLED') {
        return synced;
      }

      if (!isOrderCancellable(synced.status)) {
        throw new AppError(
          409,
          'ORDER_NOT_CANCELLABLE',
          `Order cannot be cancelled once it is ${synced.status}. Cancellation is allowed only before OUT_FOR_DELIVERY.`,
          { orderId: synced.id, status: synced.status },
        );
      }

      const cancelled = await tx.cancelOrder(synced.id, user.id, currentTime, input.reason ?? null);
      const refreshed = await tx.findOrderByIdForUser(synced.id, user.id);
      if (!refreshed) {
        throw new AppError(404, 'ORDER_NOT_FOUND', `Order "${orderId}" was not found.`);
      }
      if (!cancelled && refreshed.status !== 'CANCELLED') {
        throw new AppError(
          409,
          'ORDER_NOT_CANCELLABLE',
          `Order cannot be cancelled once it is ${refreshed.status}.`,
          { orderId: refreshed.id, status: refreshed.status },
        );
      }
      return refreshed;
    });

    return toOrderDto(order);
  }
}
