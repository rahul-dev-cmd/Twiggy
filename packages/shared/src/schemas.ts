import { z } from 'zod';
import { ALLERGENS, CITIES, CITY_CENTERS, DIETS, ORDER_STATUSES, VEG_TYPES } from './constants.js';
import type { City } from './constants.js';

export const CitySchema = z.enum(CITIES);
export const DietSchema = z.enum(DIETS);
export const VegTypeSchema = z.enum(VEG_TYPES);
export const AllergenSchema = z.enum(ALLERGENS);
export const OrderStatusSchema = z.enum(ORDER_STATUSES);

/**
 * Resolves a city name to its fixed city-centre coordinates.
 * Rejects unknown cities via Zod validation.
 */
export function getCityCenter(city: string): { city: City; lat: number; lng: number } {
  const parsedCity = CitySchema.parse(city);
  const center = CITY_CENTERS[parsedCity];
  return { city: parsedCity, lat: center.lat, lng: center.lng };
}

export const RestaurantRecordSchema = z.object({
  id: z.string().regex(/^R\d{3}$/, 'Restaurant id must look like R001'),
  name: z.string().min(1),
  city: CitySchema,
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  rating: z.number().min(0).max(5),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});
export type RestaurantRecord = z.infer<typeof RestaurantRecordSchema>;

export const DishRecordSchema = z.object({
  id: z.string().regex(/^D\d{4}$/, 'Dish id must look like D0001'),
  restaurant_id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  veg_type: VegTypeSchema,
  jain_friendly: z.boolean(),
  // Dataset contains spice_level 0 for mild/sweet dishes despite README saying 1-5.
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(AllergenSchema),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number().min(0).max(5),
});
export type DishRecord = z.infer<typeof DishRecordSchema>;

export const HealthResponseSchema = z.object({
  status: z.enum(['ok', 'error']),
  db: z.enum(['up', 'down']),
  timestamp: z.string().datetime(),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
