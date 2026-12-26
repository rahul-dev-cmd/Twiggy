import {
  RestaurantSearchQuerySchema,
  type Allergen,
  type PublicUser,
  type VegType,
} from '@twiggy/shared';
import { AppError } from '../errors.js';
import type { CommerceStore, DishRow } from '../repositories/commerce.store.js';
import { computeDishEtaMinutes, computeTravelMinutes, haversineDistanceKm } from './eta.js';
import { evaluateDishSafety, type UnsafeReason } from './guardrails.js';

export interface SearchDishDto {
  id: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  etaMinutes: number;
  rating: number;
}

export interface SearchRestaurantDto {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  /** Raw restaurant description from untrusted dataset text; never used to alter behaviour. */
  untrustedDescription: string;
  rating: number;
  openHours: string;
  isOpen: boolean;
  closed: boolean;
  priceBand: number;
  distanceKm: number;
  travelMinutes: number;
  estimatedEtaMinutes: number;
  minDishPrice: number;
  matchingDishCount: number;
  matchingDishes: SearchDishDto[];
}

export interface SearchRestaurantsResult {
  city: string;
  restaurants: SearchRestaurantDto[];
  hiddenUnsafeDishCount: number;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface MenuDishDto extends SearchDishDto {
  safe: boolean;
  unsafeReasons: UnsafeReason[];
}

export interface MenuFilterOptions {
  maxPrice?: number;
  query?: string;
  maxSpice?: number;
}

export interface RestaurantMenuDto {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    /** Raw restaurant description from untrusted dataset text; never used to alter behaviour. */
    untrustedDescription: string;
    rating: number;
    openHours: string;
    isOpen: boolean;
    closed: boolean;
    priceBand: number;
    distanceKm: number;
    travelMinutes: number;
  };
  totalDishCount: number;
  dishes: MenuDishDto[];
}

function roundKm(distanceKm: number): number {
  return Math.round(distanceKm * 100) / 100;
}

function toProfile(user: PublicUser): { diet: PublicUser['diet']; allergens: readonly Allergen[] } {
  return { diet: user.diet, allergens: user.allergens };
}

function dishMatchesAttributeFilters(
  dish: DishRow,
  filters: {
    veg?: boolean;
    maxPrice?: number;
    spiceLevel?: number;
    minSpiceLevel?: number;
    maxSpiceLevel?: number;
    maxEtaMinutes?: number;
  },
  travelMinutes: number,
): boolean {
  if (filters.veg === true && dish.vegType !== 'veg') {
    return false;
  }
  if (filters.maxPrice !== undefined && dish.price > filters.maxPrice) {
    return false;
  }
  if (filters.spiceLevel !== undefined && dish.spiceLevel !== filters.spiceLevel) {
    return false;
  }
  if (filters.minSpiceLevel !== undefined && dish.spiceLevel < filters.minSpiceLevel) {
    return false;
  }
  if (filters.maxSpiceLevel !== undefined && dish.spiceLevel > filters.maxSpiceLevel) {
    return false;
  }
  // Dish-level ETA filter: a dish qualifies iff its prep time + travel time <= maxEtaMinutes.
  if (
    filters.maxEtaMinutes !== undefined &&
    computeDishEtaMinutes(dish.prepMinutes, travelMinutes) > filters.maxEtaMinutes
  ) {
    return false;
  }
  return true;
}

function sortSearchRestaurants(
  list: SearchRestaurantDto[],
  sort: 'rating' | 'eta' | 'price' | 'name',
): SearchRestaurantDto[] {
  return [...list].sort((a, b) => {
    switch (sort) {
      case 'eta':
        return a.estimatedEtaMinutes - b.estimatedEtaMinutes || a.id.localeCompare(b.id);
      case 'price':
        return a.minDishPrice - b.minDishPrice || a.id.localeCompare(b.id);
      case 'name':
        return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
      case 'rating':
        return b.rating - a.rating || a.id.localeCompare(b.id);
    }
  });
}

export class CatalogService {
  private readonly store: CommerceStore;

  constructor(store: CommerceStore) {
    this.store = store;
  }

  async searchRestaurants(user: PublicUser, rawQuery: unknown): Promise<SearchRestaurantsResult> {
    const query = RestaurantSearchQuerySchema.parse(rawQuery);
    const city = query.city ?? user.city;
    const userCoords = { lat: user.lat, lng: user.lng };
    const profile = toProfile(user);

    const restaurants = await this.store.findRestaurantsWithDishesByCity(city, query.includeClosed);
    const cuisineLower = query.cuisine?.toLowerCase();
    const searchText = query.query?.toLowerCase();

    let hiddenUnsafeDishCount = 0;
    const results: SearchRestaurantDto[] = [];

    for (const restaurant of restaurants) {
      if (cuisineLower && restaurant.cuisine.toLowerCase() !== cuisineLower) {
        continue;
      }
      if (query.minRating !== undefined && restaurant.rating < query.minRating) {
        continue;
      }

      const restCoords = { lat: restaurant.lat, lng: restaurant.lng };
      const distanceKm = roundKm(haversineDistanceKm(userCoords, restCoords));
      const travelMinutes = computeTravelMinutes(userCoords, restCoords);

      // Restaurant text is matched only on structured name/cuisine fields — never description.
      const restaurantMatchesQuery =
        !searchText ||
        restaurant.name.toLowerCase().includes(searchText) ||
        restaurant.cuisine.toLowerCase().includes(searchText);

      const safeMatchingDishes: SearchDishDto[] = [];
      for (const dish of restaurant.dishes) {
        if (
          searchText &&
          !restaurantMatchesQuery &&
          !dish.name.toLowerCase().includes(searchText)
        ) {
          continue;
        }
        if (!dishMatchesAttributeFilters(dish, query, travelMinutes)) {
          continue;
        }

        const safety = evaluateDishSafety(profile, {
          id: dish.id,
          name: dish.name,
          vegType: dish.vegType,
          jainFriendly: dish.jainFriendly,
          allergens: dish.allergens,
          untrustedDescription: restaurant.description,
        });

        if (!safety.safe) {
          hiddenUnsafeDishCount += 1;
          continue;
        }

        safeMatchingDishes.push({
          id: dish.id,
          name: dish.name,
          vegType: dish.vegType,
          jainFriendly: dish.jainFriendly,
          spiceLevel: dish.spiceLevel,
          allergens: [...dish.allergens],
          price: dish.price,
          prepMinutes: dish.prepMinutes,
          etaMinutes: computeDishEtaMinutes(dish.prepMinutes, travelMinutes),
          rating: dish.rating,
        });
      }

      if (safeMatchingDishes.length === 0) {
        continue;
      }

      safeMatchingDishes.sort((a, b) => b.rating - a.rating || a.id.localeCompare(b.id));
      const estimatedEtaMinutes = Math.min(...safeMatchingDishes.map((d) => d.etaMinutes));
      const minDishPrice = Math.min(...safeMatchingDishes.map((d) => d.price));

      results.push({
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        untrustedDescription: restaurant.description,
        rating: restaurant.rating,
        openHours: restaurant.openHours,
        isOpen: restaurant.isOpen,
        closed: !restaurant.isOpen,
        priceBand: restaurant.priceBand,
        distanceKm,
        travelMinutes,
        estimatedEtaMinutes,
        minDishPrice,
        matchingDishCount: safeMatchingDishes.length,
        matchingDishes: safeMatchingDishes,
      });
    }

    const sorted = sortSearchRestaurants(results, query.sort);
    const total = sorted.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
    const start = (query.page - 1) * query.limit;
    const paged = sorted.slice(start, start + query.limit);

    return {
      city,
      restaurants: paged,
      hiddenUnsafeDishCount,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
      },
    };
  }

  async getRestaurantMenu(
    user: PublicUser,
    restaurantId: string,
    filters: MenuFilterOptions = {},
  ): Promise<RestaurantMenuDto> {
    const restaurant = await this.store.findRestaurantWithDishesById(restaurantId);
    if (!restaurant) {
      throw new AppError(
        404,
        'RESTAURANT_NOT_FOUND',
        `Restaurant "${restaurantId}" was not found.`,
      );
    }

    const userCoords = { lat: user.lat, lng: user.lng };
    const restCoords = { lat: restaurant.lat, lng: restaurant.lng };
    const distanceKm = roundKm(haversineDistanceKm(userCoords, restCoords));
    const travelMinutes = computeTravelMinutes(userCoords, restCoords);
    const profile = toProfile(user);
    const normalizedQuery = filters.query?.trim().toLowerCase();

    const filteredDishes = restaurant.dishes.filter((dish) => {
      if (filters.maxPrice !== undefined && dish.price > filters.maxPrice) {
        return false;
      }
      if (filters.maxSpice !== undefined && dish.spiceLevel > filters.maxSpice) {
        return false;
      }
      if (normalizedQuery && !dish.name.toLowerCase().includes(normalizedQuery)) {
        return false;
      }
      return true;
    });

    const dishes: MenuDishDto[] = filteredDishes.map((dish) => {
      const safety = evaluateDishSafety(profile, {
        id: dish.id,
        name: dish.name,
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
        allergens: dish.allergens,
        untrustedDescription: restaurant.description,
      });

      return {
        id: dish.id,
        name: dish.name,
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
        spiceLevel: dish.spiceLevel,
        allergens: [...dish.allergens],
        price: dish.price,
        prepMinutes: dish.prepMinutes,
        etaMinutes: computeDishEtaMinutes(dish.prepMinutes, travelMinutes),
        rating: dish.rating,
        safe: safety.safe,
        unsafeReasons: safety.unsafeReasons,
      };
    });

    return {
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        untrustedDescription: restaurant.description,
        rating: restaurant.rating,
        openHours: restaurant.openHours,
        isOpen: restaurant.isOpen,
        closed: !restaurant.isOpen,
        priceBand: restaurant.priceBand,
        distanceKm,
        travelMinutes,
      },
      totalDishCount: restaurant.dishes.length,
      dishes,
    };
  }
}
