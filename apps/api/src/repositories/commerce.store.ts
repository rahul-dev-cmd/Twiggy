import type { OrderStatus, VegType } from '@twiggy/shared';
import type { PublicUserRow } from '../services/user-projection.js';

export interface RestaurantRow {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
}

export interface DishRow {
  id: string;
  restaurantId: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
}

export interface RestaurantWithDishesRow extends RestaurantRow {
  dishes: DishRow[];
}

export interface DishWithRestaurantRow extends DishRow {
  restaurant: RestaurantRow;
}

export interface CartItemWithDishRow {
  dishId: string;
  quantity: number;
  dish: DishRow;
}

export interface CartWithDetailsRow {
  id: string;
  userId: string;
  restaurantId: string | null;
  restaurant: RestaurantRow | null;
  items: CartItemWithDishRow[];
}

export interface ConfirmationRow {
  id: string;
  userId: string;
  cartSnapshotJson: unknown;
  cartHash: string;
  totalAmount: number;
  requiresHighValueConfirm: boolean;
  requiresOverBudgetConfirm: boolean;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

export interface OrderItemRow {
  id: string;
  dishId: string;
  dishName: string;
  unitPrice: number;
  quantity: number;
}

export interface OrderEventRow {
  id: string;
  status: OrderStatus;
  note: string | null;
  createdAt: Date;
}

export interface OrderWithDetailsRow {
  id: string;
  userId: string;
  restaurantId: string;
  restaurant: RestaurantRow;
  confirmationId: string;
  status: OrderStatus;
  totalAmount: number;
  deliveryAddress: string;
  etaMinutes: number;
  cancelledReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  items: OrderItemRow[];
  events: OrderEventRow[];
}

export interface CreateConfirmationData {
  userId: string;
  cartSnapshotJson: Record<string, unknown>;
  cartHash: string;
  totalAmount: number;
  requiresHighValueConfirm: boolean;
  requiresOverBudgetConfirm: boolean;
  expiresAt: Date;
}

export interface CreateOrderData {
  userId: string;
  restaurantId: string;
  confirmationId: string;
  totalAmount: number;
  deliveryAddress: string;
  etaMinutes: number;
  createdAt: Date;
  items: Array<{
    dishId: string;
    dishName: string;
    unitPrice: number;
    quantity: number;
  }>;
}

export interface AdvanceStatusEvent {
  status: OrderStatus;
  note: string;
  createdAt: Date;
}

export interface CommerceTx {
  findUserProfileById(userId: string): Promise<PublicUserRow | null>;
  findDishWithRestaurantById(dishId: string): Promise<DishWithRestaurantRow | null>;
  findCartByUserId(userId: string): Promise<CartWithDetailsRow | null>;
  upsertCartItem(
    userId: string,
    restaurantId: string,
    dishId: string,
    quantity: number,
  ): Promise<CartWithDetailsRow>;
  removeCartItem(userId: string, dishId: string): Promise<CartWithDetailsRow | null>;
  clearCart(userId: string): Promise<void>;
  createConfirmation(data: CreateConfirmationData): Promise<ConfirmationRow>;
  findConfirmationById(confirmationId: string): Promise<ConfirmationRow | null>;
  /**
   * Atomic compare-and-swap consume: marks consumedAt only if currently null and owned by userId.
   * Returns true iff exactly one row was transitioned.
   */
  consumeConfirmation(confirmationId: string, userId: string, consumedAt: Date): Promise<boolean>;
  createOrder(data: CreateOrderData): Promise<OrderWithDetailsRow>;
  findOrderByIdForUser(orderId: string, userId: string): Promise<OrderWithDetailsRow | null>;
  advanceOrderStatus(
    orderId: string,
    userId: string,
    fromStatus: OrderStatus,
    toStatus: OrderStatus,
    events: AdvanceStatusEvent[],
  ): Promise<boolean>;
  cancelOrder(
    orderId: string,
    userId: string,
    cancelledAt: Date,
    reason: string | null,
  ): Promise<boolean>;
}

export interface CommerceStore {
  findRestaurantsWithDishesByCity(
    city: string,
    includeClosed: boolean,
  ): Promise<RestaurantWithDishesRow[]>;
  findRestaurantWithDishesById(restaurantId: string): Promise<RestaurantWithDishesRow | null>;
  findDishWithRestaurantById(dishId: string): Promise<DishWithRestaurantRow | null>;
  findCartByUserId(userId: string): Promise<CartWithDetailsRow | null>;
  clearCart(userId: string): Promise<void>;
  findActiveConfirmationByUserAndHash(
    userId: string,
    cartHash: string,
    totalAmount: number,
    now: Date,
  ): Promise<ConfirmationRow | null>;
  createConfirmation(data: CreateConfirmationData): Promise<ConfirmationRow>;
  listOrdersForUser(
    userId: string,
    page: number,
    limit: number,
  ): Promise<{ orders: OrderWithDetailsRow[]; total: number }>;
  findOrderByIdForUser(orderId: string, userId: string): Promise<OrderWithDetailsRow | null>;
  runInTransaction<T>(fn: (tx: CommerceTx) => Promise<T>): Promise<T>;
}
