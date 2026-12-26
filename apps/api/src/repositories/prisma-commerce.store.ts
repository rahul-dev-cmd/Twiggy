import { Prisma, type PrismaClient } from '@prisma/client';
import { PUBLIC_USER_SELECT } from '../services/user-projection.js';
import type {
  AdvanceStatusEvent,
  CartWithDetailsRow,
  CommerceStore,
  CommerceTx,
  ConfirmationRow,
  CreateConfirmationData,
  CreateOrderData,
  OrderWithDetailsRow,
} from './commerce.store.js';

const CART_INCLUDE = {
  restaurant: true,
  items: {
    include: { dish: true },
    orderBy: { dishId: 'asc' as const },
  },
} as const;

const ORDER_INCLUDE = {
  restaurant: true,
  items: { orderBy: { dishId: 'asc' as const } },
  events: { orderBy: { createdAt: 'asc' as const } },
} as const;

type PrismaTxClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

function buildTxAdapter(tx: PrismaTxClient): CommerceTx {
  return {
    async findUserProfileById(userId) {
      return tx.user.findUnique({ where: { id: userId }, select: PUBLIC_USER_SELECT });
    },

    async findDishWithRestaurantById(dishId) {
      return tx.dish.findUnique({
        where: { id: dishId },
        include: { restaurant: true },
      });
    },

    async findCartByUserId(userId): Promise<CartWithDetailsRow | null> {
      return tx.cart.findUnique({
        where: { userId },
        include: CART_INCLUDE,
      });
    },

    async upsertCartItem(userId, restaurantId, dishId, quantity): Promise<CartWithDetailsRow> {
      const cart = await tx.cart.upsert({
        where: { userId },
        create: { userId, restaurantId },
        update: { restaurantId },
        select: { id: true },
      });

      await tx.cartItem.upsert({
        where: { cartId_dishId: { cartId: cart.id, dishId } },
        create: { cartId: cart.id, dishId, quantity },
        update: { quantity },
      });

      return tx.cart.findUniqueOrThrow({
        where: { id: cart.id },
        include: CART_INCLUDE,
      });
    },

    async removeCartItem(userId, dishId): Promise<CartWithDetailsRow | null> {
      const cart = await tx.cart.findUnique({
        where: { userId },
        select: { id: true },
      });
      if (!cart) {
        return null;
      }

      const deleted = await tx.cartItem.deleteMany({
        where: { cartId: cart.id, dishId },
      });
      if (deleted.count === 0) {
        return null;
      }

      const remainingCount = await tx.cartItem.count({ where: { cartId: cart.id } });
      if (remainingCount === 0) {
        await tx.cart.update({
          where: { id: cart.id },
          data: { restaurantId: null },
        });
      }

      return tx.cart.findUniqueOrThrow({
        where: { id: cart.id },
        include: CART_INCLUDE,
      });
    },

    async clearCart(userId): Promise<void> {
      const cart = await tx.cart.findUnique({
        where: { userId },
        select: { id: true },
      });
      if (!cart) {
        return;
      }
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({ where: { id: cart.id }, data: { restaurantId: null } });
    },

    async createConfirmation(data: CreateConfirmationData): Promise<ConfirmationRow> {
      return tx.orderConfirmation.create({
        data: {
          userId: data.userId,
          cartSnapshotJson: data.cartSnapshotJson as Prisma.InputJsonValue,
          cartHash: data.cartHash,
          totalAmount: data.totalAmount,
          requiresHighValueConfirm: data.requiresHighValueConfirm,
          requiresOverBudgetConfirm: data.requiresOverBudgetConfirm,
          expiresAt: data.expiresAt,
        },
      });
    },

    async findConfirmationById(confirmationId): Promise<ConfirmationRow | null> {
      return tx.orderConfirmation.findUnique({
        where: { id: confirmationId },
      });
    },

    async consumeConfirmation(confirmationId, userId, consumedAt): Promise<boolean> {
      const result = await tx.orderConfirmation.updateMany({
        where: {
          id: confirmationId,
          userId,
          consumedAt: null,
        },
        data: { consumedAt },
      });
      return result.count === 1;
    },

    async createOrder(data: CreateOrderData): Promise<OrderWithDetailsRow> {
      return tx.order.create({
        data: {
          userId: data.userId,
          restaurantId: data.restaurantId,
          confirmationId: data.confirmationId,
          status: 'PLACED',
          totalAmount: data.totalAmount,
          deliveryAddress: data.deliveryAddress,
          etaMinutes: data.etaMinutes,
          createdAt: data.createdAt,
          items: {
            create: data.items,
          },
          events: {
            create: [
              {
                status: 'PLACED',
                note: 'Order placed',
                createdAt: data.createdAt,
              },
            ],
          },
        },
        include: ORDER_INCLUDE,
      });
    },

    async findOrderByIdForUser(orderId, userId): Promise<OrderWithDetailsRow | null> {
      return tx.order.findFirst({
        where: { id: orderId, userId },
        include: ORDER_INCLUDE,
      });
    },

    async advanceOrderStatus(
      orderId,
      userId,
      fromStatus,
      toStatus,
      events: AdvanceStatusEvent[],
    ): Promise<boolean> {
      const updated = await tx.order.updateMany({
        where: { id: orderId, userId, status: fromStatus },
        data: { status: toStatus },
      });
      if (updated.count !== 1) {
        return false;
      }
      if (events.length > 0) {
        await tx.orderEvent.createMany({
          data: events.map((event) => ({
            orderId,
            status: event.status,
            note: event.note,
            createdAt: event.createdAt,
          })),
        });
      }
      return true;
    },

    async cancelOrder(orderId, userId, cancelledAt, reason): Promise<boolean> {
      const updated = await tx.order.updateMany({
        where: {
          id: orderId,
          userId,
          status: { in: ['PLACED', 'ACCEPTED', 'PREPARING'] },
        },
        data: {
          status: 'CANCELLED',
          cancelledReason: reason,
        },
      });
      if (updated.count !== 1) {
        return false;
      }
      await tx.orderEvent.create({
        data: {
          orderId,
          status: 'CANCELLED',
          note: reason ? `Order cancelled: ${reason}` : 'Order cancelled by user',
          createdAt: cancelledAt,
        },
      });
      return true;
    },
  };
}

export function createPrismaCommerceStore(prisma: PrismaClient): CommerceStore {
  return {
    async findRestaurantsWithDishesByCity(city, includeClosed) {
      return prisma.restaurant.findMany({
        where: includeClosed ? { city } : { city, isOpen: true },
        include: { dishes: { orderBy: { id: 'asc' } } },
        orderBy: { id: 'asc' },
      });
    },

    async findRestaurantWithDishesById(restaurantId) {
      return prisma.restaurant.findUnique({
        where: { id: restaurantId },
        include: { dishes: { orderBy: { id: 'asc' } } },
      });
    },

    async findDishWithRestaurantById(dishId) {
      return prisma.dish.findUnique({
        where: { id: dishId },
        include: { restaurant: true },
      });
    },

    async findCartByUserId(userId) {
      return prisma.cart.findUnique({
        where: { userId },
        include: CART_INCLUDE,
      });
    },

    async clearCart(userId) {
      await prisma.$transaction(async (tx) => {
        await buildTxAdapter(tx).clearCart(userId);
      });
    },

    async findActiveConfirmationByUserAndHash(userId, cartHash, totalAmount, now) {
      return prisma.orderConfirmation.findFirst({
        where: {
          userId,
          cartHash,
          totalAmount,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
    },

    async createConfirmation(data) {
      return buildTxAdapter(prisma).createConfirmation(data);
    },

    async listOrdersForUser(userId, page, limit) {
      const skip = (page - 1) * limit;
      const [orders, total] = await Promise.all([
        prisma.order.findMany({
          where: { userId },
          include: ORDER_INCLUDE,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip,
          take: limit,
        }),
        prisma.order.count({ where: { userId } }),
      ]);
      return { orders, total };
    },

    async findOrderByIdForUser(orderId, userId) {
      return prisma.order.findFirst({
        where: { id: orderId, userId },
        include: ORDER_INCLUDE,
      });
    },

    async runInTransaction<T>(fn: (tx: CommerceTx) => Promise<T>): Promise<T> {
      return prisma.$transaction(async (tx) => fn(buildTxAdapter(tx)), {
        maxWait: 10_000,
        timeout: 15_000,
      });
    },
  };
}
