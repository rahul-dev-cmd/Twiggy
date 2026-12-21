import { describe, expect, it } from 'vitest';
import {
  ALLERGENS,
  CITIES,
  CITY_CENTERS,
  DIETS,
  HIGH_VALUE_THRESHOLD_INR,
  DishRecordSchema,
  getCityCenter,
} from '@twiggy/shared';

describe('shared constants and schemas', () => {
  it('supports all 4 diet values and all 7 allergens', () => {
    expect(DIETS).toEqual(['veg', 'jain', 'eggetarian', 'nonveg']);
    expect(ALLERGENS).toEqual(['dairy', 'egg', 'gluten', 'peanut', 'shellfish', 'soy', 'tree_nut']);
    expect(HIGH_VALUE_THRESHOLD_INR).toBe(2000);
  });

  it('returns fixed city-centre coordinates for known cities', () => {
    for (const city of CITIES) {
      const resolved = getCityCenter(city);
      expect(resolved.city).toBe(city);
      expect(resolved.lat).toBe(CITY_CENTERS[city].lat);
      expect(resolved.lng).toBe(CITY_CENTERS[city].lng);
    }
  });

  it('rejects unknown cities', () => {
    expect(() => getCityCenter('Kolkata')).toThrow();
    expect(() => getCityCenter('')).toThrow();
    expect(() => getCityCenter('bengaluru')).toThrow();
  });

  it('accepts spice_level 0 for mild dishes and rejects out-of-range values', () => {
    const base = {
      id: 'D0001',
      restaurant_id: 'R001',
      name: 'Idli Sambar',
      veg_type: 'veg' as const,
      jain_friendly: true,
      allergens: [],
      price: 150,
      prep_minutes: 12,
      rating: 4.5,
    };
    expect(DishRecordSchema.parse({ ...base, spice_level: 0 }).spice_level).toBe(0);
    expect(DishRecordSchema.parse({ ...base, spice_level: 5 }).spice_level).toBe(5);
    expect(() => DishRecordSchema.parse({ ...base, spice_level: 6 })).toThrow();
    expect(() => DishRecordSchema.parse({ ...base, spice_level: -1 })).toThrow();
  });
});
