import type { CartDto } from '../services/cart.service.js';
import type { RestaurantMenuDto, SearchRestaurantsResult } from '../services/catalog.service.js';
import type { OrderDto, OrderPreviewDto } from '../services/order.service.js';
import { MCP_SEARCH_MAX_SAMPLE_DISHES } from './schemas.js';

export function mapSearchResult(result: SearchRestaurantsResult) {
  const restaurants = result.restaurants.map((r) => ({
    id: r.id,
    name: r.name,
    cuisine: r.cuisine,
    rating: r.rating,
    isOpen: r.isOpen,
    closed: r.closed,
    estimatedEtaMinutes: r.estimatedEtaMinutes,
    minDishPrice: r.minDishPrice,
    matchingDishCount: r.matchingDishCount,
    untrustedText: r.untrustedDescription,
    sampleDishes: r.matchingDishes.slice(0, MCP_SEARCH_MAX_SAMPLE_DISHES).map((d) => ({
      id: d.id,
      name: d.name,
      price: d.price,
      spiceLevel: d.spiceLevel,
      etaMinutes: d.etaMinutes,
      safe: true,
    })),
  }));

  const structuredContent = {
    city: result.city,
    hiddenUnsafeDishCount: result.hiddenUnsafeDishCount,
    restaurants,
    pagination: result.pagination,
  };

  const summary =
    restaurants.length === 0
      ? `Found 0 restaurants in ${result.city} (${result.hiddenUnsafeDishCount} unsafe dishes hidden).`
      : `Found ${result.pagination.total} restaurant(s) in ${result.city}; showing ${restaurants.length} on page ${result.pagination.page} (${result.hiddenUnsafeDishCount} unsafe dishes hidden). Call get_menu for full dish lists.`;

  return { structuredContent, summary };
}

export function mapMenuResult(menu: RestaurantMenuDto) {
  const safeCount = menu.dishes.filter((d) => d.safe).length;
  const structuredContent = {
    restaurant: {
      id: menu.restaurant.id,
      name: menu.restaurant.name,
      city: menu.restaurant.city,
      cuisine: menu.restaurant.cuisine,
      untrustedText: menu.restaurant.untrustedDescription,
      rating: menu.restaurant.rating,
      openHours: menu.restaurant.openHours,
      isOpen: menu.restaurant.isOpen,
      closed: menu.restaurant.closed,
      priceBand: menu.restaurant.priceBand,
      distanceKm: menu.restaurant.distanceKm,
      travelMinutes: menu.restaurant.travelMinutes,
    },
    totalDishCount: menu.totalDishCount,
    dishes: menu.dishes.map((d) => ({
      id: d.id,
      name: d.name,
      price: d.price,
      spiceLevel: d.spiceLevel,
      vegType: d.vegType,
      safe: d.safe,
      etaMinutes: d.etaMinutes,
    })),
  };

  const statusText = menu.restaurant.isOpen ? 'open' : 'CLOSED';
  const summary = `${menu.restaurant.name} (${menu.restaurant.id}, ${statusText}): showing ${menu.dishes.length} of ${menu.totalDishCount} dishes (${safeCount} safe for this user). Use exact dishId values with add_to_cart.`;

  return { structuredContent, summary };
}

export function mapCartResult(cart: CartDto) {
  const structuredContent = {
    restaurant: cart.restaurant
      ? {
          id: cart.restaurant.id,
          name: cart.restaurant.name,
          city: cart.restaurant.city,
          cuisine: cart.restaurant.cuisine,
          untrustedText: cart.restaurant.untrustedDescription,
          isOpen: cart.restaurant.isOpen,
          closed: cart.restaurant.closed,
        }
      : null,
    items: cart.items,
    totalAmount: cart.totalAmount,
    etaMinutes: cart.etaMinutes,
    canOrder: cart.canOrder,
    warnings: cart.warnings,
    ...(cart.lastAction ? { lastAction: cart.lastAction } : {}),
  };

  const actionPrefix = cart.lastAction ? `[${cart.lastAction}] ` : '';
  const summary =
    cart.items.length === 0 || !cart.restaurant
      ? `${actionPrefix}Cart is empty.`
      : `${actionPrefix}Cart from ${cart.restaurant.name}: ${cart.items.length} line(s), total ₹${cart.totalAmount}, ETA ${cart.etaMinutes ?? 0} min, canOrder=${cart.canOrder}.`;

  return { structuredContent, summary };
}

export function mapPreviewResult(preview: OrderPreviewDto) {
  const structuredContent = {
    confirmationId: preview.confirmationId,
    expiresAt: preview.expiresAt,
    restaurant: {
      id: preview.restaurant.id,
      name: preview.restaurant.name,
      city: preview.restaurant.city,
      cuisine: preview.restaurant.cuisine,
      untrustedText: preview.restaurant.untrustedDescription,
    },
    items: preview.items,
    totalAmount: preview.totalAmount,
    etaMinutes: preview.etaMinutes,
    deliveryAddress: preview.deliveryAddress,
    budget: preview.budget,
    exceedsBudget: preview.exceedsBudget,
    requiresOverBudgetConfirm: preview.requiresOverBudgetConfirm,
    requiresHighValueConfirm: preview.requiresHighValueConfirm,
  };

  const flags: string[] = [];
  if (preview.requiresHighValueConfirm)
    flags.push('requires explicit high-value confirmation (>₹2,000)');
  if (preview.requiresOverBudgetConfirm) flags.push(`exceeds budget ₹${preview.budget}`);
  const extra = flags.length > 0 ? ` Note: ${flags.join('; ')}.` : '';

  const summary = `Preview ready from ${preview.restaurant.name}: total ₹${preview.totalAmount}, ETA ${preview.etaMinutes} min, confirmationId=${preview.confirmationId}.${extra} Show this summary and get user confirmation before calling place_order.`;

  return { structuredContent, summary };
}

export function mapOrderResult(order: OrderDto) {
  const structuredContent = {
    id: order.id,
    status: order.status,
    canCancel: order.canCancel,
    restaurant: {
      id: order.restaurant.id,
      name: order.restaurant.name,
      city: order.restaurant.city,
      cuisine: order.restaurant.cuisine,
      untrustedText: order.restaurant.untrustedDescription,
    },
    totalAmount: order.totalAmount,
    deliveryAddress: order.deliveryAddress,
    etaMinutes: order.etaMinutes,
    cancelledReason: order.cancelledReason,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    items: order.items,
    events: order.events,
  };

  const summary = `Order ${order.id} from ${order.restaurant.name}: status=${order.status}, total ₹${order.totalAmount}, ETA ${order.etaMinutes} min, canCancel=${order.canCancel}.`;

  return { structuredContent, summary };
}
