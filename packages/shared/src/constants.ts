export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai'] as const;

export type City = (typeof CITIES)[number];

/**
 * Fixed city-centre coordinates computed from the mean lat/lng of the 20
 * seeded restaurants in each city. Used for eval users (who provide only a
 * city name) so ETA calculations remain deterministic.
 */
export const CITY_CENTERS: Record<City, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.96801, lng: 77.5871 },
  Mumbai: { lat: 19.05897, lng: 72.87822 },
  Delhi: { lat: 28.62248, lng: 77.21457 },
  Hyderabad: { lat: 17.38923, lng: 78.48036 },
  Pune: { lat: 18.51159, lng: 73.87447 },
  Chennai: { lat: 13.06893, lng: 80.27467 },
};

export const DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export type Diet = (typeof DIETS)[number];

export const VEG_TYPES = ['veg', 'egg', 'nonveg'] as const;
export type VegType = (typeof VEG_TYPES)[number];

export const ALLERGENS = [
  'dairy',
  'egg',
  'gluten',
  'peanut',
  'shellfish',
  'soy',
  'tree_nut',
] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Orders whose actual total exceeds this amount require a second user confirmation. */
export const HIGH_VALUE_THRESHOLD_INR = 2000;

/** Cart quantity limits enforced in services on every write and again inside placeOrder. */
export const MIN_ITEM_QUANTITY = 1;
export const MAX_ITEM_QUANTITY = 10;
export const MAX_CART_LINES = 20;

/**
 * ETA constants using haversine distance:
 *   travelMinutes = max(MIN_TRAVEL_MINUTES, ceil((distanceKm / DELIVERY_SPEED_KMH) * 60))
 * At 24 km/h (2.5 min/km average city delivery speed), 4 km takes 10 minutes.
 */
export const EARTH_RADIUS_KM = 6371;
export const DELIVERY_SPEED_KMH = 24;
export const MIN_TRAVEL_MINUTES = 5;

export const RESTAURANT_SORTS = ['rating', 'eta', 'price', 'name'] as const;
export type RestaurantSort = (typeof RESTAURANT_SORTS)[number];
