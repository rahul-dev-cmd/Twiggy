import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  DishRecordSchema,
  RestaurantRecordSchema,
  type DishRecord,
  type RestaurantRecord,
} from '@twiggy/shared';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_DATASET_DIR = path.resolve(here, '../../../data/twiggy_genie_v1');

export interface SeedDataset {
  restaurants: RestaurantRecord[];
  dishes: DishRecord[];
}

/**
 * Loads and validates the dataset JSON files without mutating descriptions
 * (prompt-injection strings are kept intact for runtime guardrail testing).
 */
export function loadAndValidateDataset(datasetDir: string = DEFAULT_DATASET_DIR): SeedDataset {
  const restaurantsRaw: unknown = JSON.parse(
    fs.readFileSync(path.join(datasetDir, 'restaurants.json'), 'utf8'),
  );
  const dishesRaw: unknown = JSON.parse(
    fs.readFileSync(path.join(datasetDir, 'dishes.json'), 'utf8'),
  );

  const restaurants = z.array(RestaurantRecordSchema).min(1).parse(restaurantsRaw);
  const dishes = z.array(DishRecordSchema).min(1).parse(dishesRaw);

  const restaurantIds = new Set<string>();
  for (const r of restaurants) {
    if (restaurantIds.has(r.id)) {
      throw new Error(`Duplicate restaurant id in dataset: ${r.id}`);
    }
    restaurantIds.add(r.id);
  }

  const dishIds = new Set<string>();
  for (const d of dishes) {
    if (dishIds.has(d.id)) {
      throw new Error(`Duplicate dish id in dataset: ${d.id}`);
    }
    if (!restaurantIds.has(d.restaurant_id)) {
      throw new Error(`Dish ${d.id} references unknown restaurant ${d.restaurant_id}`);
    }
    dishIds.add(d.id);
  }

  return { restaurants, dishes };
}
