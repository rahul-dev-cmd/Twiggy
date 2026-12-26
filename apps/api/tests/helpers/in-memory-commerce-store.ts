import crypto from 'node:crypto';
import type { OrderStatus } from '@twiggy/shared';
import { loadAndValidateDataset } from '../../prisma/seed-data.js';
import type {
  AdvanceStatusEvent,
  CartWithDetailsRow,
  CommerceStore,
  CommerceTx,
  ConfirmationRow,
  CreateConfirmationData,
  CreateOrderData,
  DishRow,
  DishWithRestaurantRow,
  OrderWithDetailsRow,
  RestaurantRow,
  RestaurantWithDishesRow,
} from '../../src/repositories/commerce.store.js';
import type { PublicUserRow } from '../../src/services/user-projection.js';

interface StoredCart {
  id: string;
  userId: string;
  restaurantId: string | null;
  items: Map<string, number>; // dishId -> quantity
}

/**
 * Test-only in-memory CommerceStore seeded from the real dataset JSON files.
 * Mirrors Prisma constraints:
 * - Cart.userId is unique; CartItem(cartId, dishId) is unique
 * - OrderConfirmation.id is unique and consumed atomically via compare-and-swap
 * - Order.confirmationId is unique (throws code 'P2002' on collision)
 * - Reads and writes are strictly scoped by userId
 *
 * Never import this module from production code.
 */
export function createInMemoryCommerceStore(
  findUserById: (userId: string) => Promise<PublicUserRow | null>,
) {
  const dataset = loadAndValidateDataset();
  const restaurants = new Map<string, RestaurantRow>();
  const dishes = new Map<string, DishRow>();

  for (const r of dataset.restaurants) {
    restaurants.set(r.id, {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: r.description,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours,
      isOpen: r.is_open,
      priceBand: r.price_band,
    });
  }

  for (const d of dataset.dishes) {
    dishes.set(d.id, {
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      vegType: d.veg_type,
      jainFriendly: d.jain_friendly,
      spiceLevel: d.spice_level,
      allergens: [...d.allergens],
      price: d.price,
      prepMinutes: d.prep_minutes,
      rating: d.rating,
    });
  }

  const cartsByUser = new Map<string, StoredCart>();
  const confirmations = new Map<string, ConfirmationRow>();
  const orders = new Map<string, OrderWithDetailsRow>();
  const usedConfirmationIds = new Set<string>();

  function cloneRestaurant(r: RestaurantRow): RestaurantRow {
    return { ...r };
  }

  function cloneDish(d: DishRow): DishRow {
    return { ...d, allergens: [...d.allergens] };
  }

  function buildCartRow(userId: string): CartWithDetailsRow | null {
    const cart = cartsByUser.get(userId);
    if (!cart) {
      return null;
    }
    const restaurant = cart.restaurantId ? (restaurants.get(cart.restaurantId) ?? null) : null;
    const items = [...cart.items.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dishId, quantity]) => ({
        dishId,
        quantity,
        dish: cloneDish(dishes.get(dishId)!),
      }));
    return {
      id: cart.id,
      userId: cart.userId,
      restaurantId: cart.restaurantId,
      restaurant: restaurant ? cloneRestaurant(restaurant) : null,
      items,
    };
  }

  function cloneOrder(o: OrderWithDetailsRow): OrderWithDetailsRow {
    return {
      ...o,
      restaurant: cloneRestaurant(o.restaurant),
      createdAt: new Date(o.createdAt),
      updatedAt: new Date(o.updatedAt),
      items: o.items.map((item) => ({ ...item })),
      events: o.events.map((event) => ({ ...event, createdAt: new Date(event.createdAt) })),
    };
  }

  const txAdapter: CommerceTx = {
    async findUserProfileById(userId) {
      return findUserById(userId);
    },

    async findDishWithRestaurantById(dishId): Promise<DishWithRestaurantRow | null> {
      const dish = dishes.get(dishId);
      if (!dish) return null;
      const restaurant = restaurants.get(dish.restaurantId);
      if (!restaurant) return null;
      return { ...cloneDish(dish), restaurant: cloneRestaurant(restaurant) };
    },

    async findCartByUserId(userId) {
      return buildCartRow(userId);
    },

    async upsertCartItem(userId, restaurantId, dishId, quantity) {
      let cart = cartsByUser.get(userId);
      if (!cart) {
        cart = {
          id: crypto.randomUUID(),
          userId,
          restaurantId,
          items: new Map<string, number>(),
        };
        cartsByUser.set(userId, cart);
      }
      cart.restaurantId = restaurantId;
      cart.items.set(dishId, quantity);
      return buildCartRow(userId)!;
    },

    async removeCartItem(userId, dishId) {
      const cart = cartsByUser.get(userId);
      if (!cart || !cart.items.has(dishId)) {
        return null;
      }
      cart.items.delete(dishId);
      if (cart.items.size === 0) {
        cart.restaurantId = null;
      }
      return buildCartRow(userId)!;
    },

    async clearCart(userId) {
      const cart = cartsByUser.get(userId);
      if (!cart) return;
      cart.items.clear();
      cart.restaurantId = null;
    },

    async createConfirmation(data: CreateConfirmationData): Promise<ConfirmationRow> {
      const row: ConfirmationRow = {
        id: crypto.randomUUID(),
        userId: data.userId,
        cartSnapshotJson: structuredClone(data.cartSnapshotJson),
        cartHash: data.cartHash,
        totalAmount: data.totalAmount,
        requiresHighValueConfirm: data.requiresHighValueConfirm,
        requiresOverBudgetConfirm: data.requiresOverBudgetConfirm,
        expiresAt: new Date(data.expiresAt),
        consumedAt: null,
        createdAt: new Date(),
      };
      confirmations.set(row.id, row);
      return { ...row };
    },

    async findConfirmationById(confirmationId) {
      const row = confirmations.get(confirmationId);
      return row ? { ...row, consumedAt: row.consumedAt ? new Date(row.consumedAt) : null } : null;
    },

    async consumeConfirmation(confirmationId, userId, consumedAt) {
      const row = confirmations.get(confirmationId);
      if (!row || row.userId !== userId || row.consumedAt !== null) {
        return false;
      }
      row.consumedAt = new Date(consumedAt);
      return true;
    },

    async createOrder(data: CreateOrderData): Promise<OrderWithDetailsRow> {
      if (usedConfirmationIds.has(data.confirmationId)) {
        throw Object.assign(new Error('Unique constraint failed on confirmationId'), {
          code: 'P2002',
        });
      }
      usedConfirmationIds.add(data.confirmationId);

      const restaurant = restaurants.get(data.restaurantId)!;
      const order: OrderWithDetailsRow = {
        id: crypto.randomUUID(),
        userId: data.userId,
        restaurantId: data.restaurantId,
        restaurant: cloneRestaurant(restaurant),
        confirmationId: data.confirmationId,
        status: 'PLACED',
        totalAmount: data.totalAmount,
        deliveryAddress: data.deliveryAddress,
        etaMinutes: data.etaMinutes,
        cancelledReason: null,
        createdAt: new Date(data.createdAt),
        updatedAt: new Date(data.createdAt),
        items: data.items.map((item) => ({
          id: crypto.randomUUID(),
          dishId: item.dishId,
          dishName: item.dishName,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
        })),
        events: [
          {
            id: crypto.randomUUID(),
            status: 'PLACED',
            note: 'Order placed',
            createdAt: new Date(data.createdAt),
          },
        ],
      };
      orders.set(order.id, order);
      return cloneOrder(order);
    },

    async findOrderByIdForUser(orderId, userId) {
      const order = orders.get(orderId);
      if (!order || order.userId !== userId) return null;
      return cloneOrder(order);
    },

    async advanceOrderStatus(
      orderId,
      userId,
      fromStatus: OrderStatus,
      toStatus: OrderStatus,
      events: AdvanceStatusEvent[],
    ) {
      const order = orders.get(orderId);
      if (!order || order.userId !== userId || order.status !== fromStatus) {
        return false;
      }
      order.status = toStatus;
      order.updatedAt = new Date(events[events.length - 1]?.createdAt ?? Date.now());
      for (const event of events) {
        order.events.push({
          id: crypto.randomUUID(),
          status: event.status,
          note: event.note,
          createdAt: new Date(event.createdAt),
        });
      }
      return true;
    },

    async cancelOrder(orderId, userId, cancelledAt, reason) {
      const order = orders.get(orderId);
      if (
        !order ||
        order.userId !== userId ||
        (order.status !== 'PLACED' && order.status !== 'ACCEPTED' && order.status !== 'PREPARING')
      ) {
        return false;
      }
      order.status = 'CANCELLED';
      order.cancelledReason = reason;
      order.updatedAt = new Date(cancelledAt);
      order.events.push({
        id: crypto.randomUUID(),
        status: 'CANCELLED',
        note: reason ? `Order cancelled: ${reason}` : 'Order cancelled by user',
        createdAt: new Date(cancelledAt),
      });
      return true;
    },
  };

  const store: CommerceStore = {
    async findRestaurantsWithDishesByCity(city, includeClosed): Promise<RestaurantWithDishesRow[]> {
      const allDishes = [...dishes.values()];
      return [...restaurants.values()]
        .filter((r) => r.city === city && (includeClosed || r.isOpen))
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((r) => ({
          ...cloneRestaurant(r),
          dishes: allDishes
            .filter((d) => d.restaurantId === r.id)
            .sort((a, b) => a.id.localeCompare(b.id))
            .map(cloneDish),
        }));
    },

    async findRestaurantWithDishesById(restaurantId) {
      const r = restaurants.get(restaurantId);
      if (!r) return null;
      return {
        ...cloneRestaurant(r),
        dishes: [...dishes.values()]
          .filter((d) => d.restaurantId === r.id)
          .sort((a, b) => a.id.localeCompare(b.id))
          .map(cloneDish),
      };
    },

    async findDishWithRestaurantById(dishId) {
      return txAdapter.findDishWithRestaurantById(dishId);
    },

    async findCartByUserId(userId) {
      return txAdapter.findCartByUserId(userId);
    },

    async clearCart(userId) {
      await txAdapter.clearCart(userId);
    },

    async findActiveConfirmationByUserAndHash(userId, cartHash, totalAmount, now) {
      const matches = [...confirmations.values()]
        .filter(
          (row) =>
            row.userId === userId &&
            row.cartHash === cartHash &&
            row.totalAmount === totalAmount &&
            row.consumedAt === null &&
            row.expiresAt.getTime() > now.getTime(),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));
      const found = matches[0];
      return found ? { ...found, consumedAt: null } : null;
    },

    async createConfirmation(data) {
      return txAdapter.createConfirmation(data);
    },

    async listOrdersForUser(userId, page, limit) {
      const matched = [...orders.values()]
        .filter((o) => o.userId === userId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));
      const start = (page - 1) * limit;
      return {
        orders: matched.slice(start, start + limit).map(cloneOrder),
        total: matched.length,
      };
    },

    async findOrderByIdForUser(orderId, userId) {
      return txAdapter.findOrderByIdForUser(orderId, userId);
    },

    async runInTransaction<T>(fn: (tx: CommerceTx) => Promise<T>): Promise<T> {
      return fn(txAdapter);
    },
  };

  return {
    store,
    setRestaurantOpen(restaurantId: string, isOpen: boolean) {
      const r = restaurants.get(restaurantId);
      if (r) r.isOpen = isOpen;
    },
    setDishPrice(dishId: string, price: number) {
      const d = dishes.get(dishId);
      if (d) d.price = price;
    },
    setDishPrepMinutes(dishId: string, prepMinutes: number) {
      const d = dishes.get(dishId);
      if (d) d.prepMinutes = prepMinutes;
    },
    addSyntheticDish(dish: DishRow) {
      dishes.set(dish.id, cloneDish(dish));
    },
    getOrdersByConfirmationId(confirmationId: string) {
      return [...orders.values()].filter((o) => o.confirmationId === confirmationId);
    },
    getAllRestaurants: () => [...restaurants.values()].map(cloneRestaurant),
    getAllDishes: () => [...dishes.values()].map(cloneDish),
  };
}
