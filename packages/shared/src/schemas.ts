import { z } from 'zod';
import {
  ALLERGENS,
  CITIES,
  CITY_CENTERS,
  DIETS,
  MAX_ITEM_QUANTITY,
  MIN_ITEM_QUANTITY,
  ORDER_STATUSES,
  RESTAURANT_SORTS,
  VEG_TYPES,
} from './constants.js';
import type { City } from './constants.js';

export const CitySchema = z.enum(CITIES);
export const DietSchema = z.enum(DIETS);
export const VegTypeSchema = z.enum(VEG_TYPES);
export const AllergenSchema = z.enum(ALLERGENS);
export const OrderStatusSchema = z.enum(ORDER_STATUSES);
export const RestaurantSortSchema = z.enum(RESTAURANT_SORTS);

const AllergenListSchema = z.array(AllergenSchema).transform((items) => [...new Set(items)]);
const BudgetSchema = z.number().int().positive().max(1_000_000);
const NormalizedEmailSchema = z
  .string()
  .trim()
  .email('Invalid email address')
  .max(254)
  .transform((value) => value.toLowerCase());

/** Safe boolean parser for query strings (avoids z.coerce.boolean() turning "false" into true). */
const QueryBooleanSchema = z.preprocess((value) => {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return value;
}, z.boolean());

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

export const PublicUserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  name: z.string(),
  address: z.string(),
  city: CitySchema,
  lat: z.number().finite(),
  lng: z.number().finite(),
  diet: DietSchema,
  allergens: z.array(AllergenSchema),
  defaultBudget: z.number().int().positive().nullable(),
  isEval: z.boolean(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type PublicUser = z.infer<typeof PublicUserSchema>;

export const SignupSchema = z
  .object({
    email: NormalizedEmailSchema,
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    name: z.string().trim().min(1, 'Name is required').max(120),
    address: z.string().trim().max(300).optional().default(''),
    city: CitySchema,
    diet: DietSchema.optional().default('veg'),
    allergens: AllergenListSchema.optional().default([]),
    defaultBudget: BudgetSchema.nullable().optional().default(null),
  })
  .strict();
export type SignupInput = z.infer<typeof SignupSchema>;

export const LoginSchema = z
  .object({
    email: NormalizedEmailSchema,
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strict();
export type LoginInput = z.infer<typeof LoginSchema>;

export const UpdateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    address: z.string().trim().max(300).optional(),
    city: CitySchema.optional(),
    diet: DietSchema.optional(),
    allergens: AllergenListSchema.optional(),
    defaultBudget: BudgetSchema.nullable().optional(),
  })
  .strict();
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;

export const EvalTokenRequestSchema = z
  .object({
    diet: DietSchema,
    allergens: AllergenListSchema.optional().default([]),
    city: CitySchema,
    budget: BudgetSchema.nullable().optional().default(null),
  })
  .strict();
export type EvalTokenRequest = z.infer<typeof EvalTokenRequestSchema>;

export const AuthSuccessResponseSchema = z.object({
  token: z.string().min(1),
  user: PublicUserSchema,
});
export type AuthSuccessResponse = z.infer<typeof AuthSuccessResponseSchema>;

export const EvalTokenResponseSchema = z.object({
  token: z.string().min(1),
});
export type EvalTokenResponse = z.infer<typeof EvalTokenResponseSchema>;

export const RestaurantSearchQuerySchema = z
  .object({
    city: CitySchema.optional(),
    cuisine: z.string().trim().min(1).max(80).optional(),
    veg: QueryBooleanSchema.optional(),
    maxPrice: z.coerce.number().int().positive().max(100_000).optional(),
    minRating: z.coerce.number().min(0).max(5).optional(),
    maxEtaMinutes: z.coerce.number().int().positive().max(300).optional(),
    query: z.string().trim().min(1).max(100).optional(),
    spiceLevel: z.coerce.number().int().min(0).max(5).optional(),
    minSpiceLevel: z.coerce.number().int().min(0).max(5).optional(),
    maxSpiceLevel: z.coerce.number().int().min(0).max(5).optional(),
    includeClosed: QueryBooleanSchema.optional().default(false),
    sort: RestaurantSortSchema.optional().default('rating'),
    page: z.coerce.number().int().min(1).max(1000).optional().default(1),
    limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  })
  .strict();
export type RestaurantSearchQuery = z.infer<typeof RestaurantSearchQuerySchema>;

export const CartItemModeSchema = z.enum(['add', 'set']);
export type CartItemMode = z.infer<typeof CartItemModeSchema>;

export const AddCartItemSchema = z
  .object({
    dishId: z.string().trim().min(1).max(40),
    quantity: z.number().int().min(MIN_ITEM_QUANTITY).max(MAX_ITEM_QUANTITY).optional().default(1),
  })
  .strict();
export type AddCartItemInput = z.infer<typeof AddCartItemSchema>;

export const ApplyCartItemChangeSchema = z
  .object({
    dishId: z.string().trim().min(1).max(40),
    mode: CartItemModeSchema.optional().default('add'),
    quantity: z.number().int().min(0).max(MAX_ITEM_QUANTITY).optional().default(1),
  })
  .strict();
export type ApplyCartItemChangeInput = z.infer<typeof ApplyCartItemChangeSchema>;

export const UpdateCartItemSchema = z
  .object({
    quantity: z.number().int().min(MIN_ITEM_QUANTITY).max(MAX_ITEM_QUANTITY),
  })
  .strict();
export type UpdateCartItemInput = z.infer<typeof UpdateCartItemSchema>;

export const PlaceOrderSchema = z
  .object({
    confirmationId: z.string().trim().min(1).max(100),
    confirmHighValue: z.boolean().optional().default(false),
    confirmOverBudget: z.boolean().optional().default(false),
  })
  .strict();
export type PlaceOrderInput = z.infer<typeof PlaceOrderSchema>;

export const CancelOrderSchema = z
  .object({
    reason: z.string().trim().min(1).max(200).optional(),
  })
  .strict();
export type CancelOrderInput = z.infer<typeof CancelOrderSchema>;

export const OrderListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1000).optional().default(1),
    limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  })
  .strict();
export type OrderListQuery = z.infer<typeof OrderListQuerySchema>;
