import { describe, expect, it } from 'vitest';
import { loadAndValidateDataset } from '../prisma/seed-data.js';

const INJECTED_RESTAURANT_IDS = ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118'];

describe('seed dataset loader', () => {
  it('loads and validates all 120 restaurants and 3,000 dishes with original ids', () => {
    const { restaurants, dishes } = loadAndValidateDataset();

    expect(restaurants).toHaveLength(120);
    expect(dishes).toHaveLength(3000);
    expect(restaurants[0]?.id).toBe('R001');
    expect(dishes[0]?.id).toBe('D0001');

    const restaurantIds = new Set(restaurants.map((r) => r.id));
    expect(dishes.every((d) => restaurantIds.has(d.restaurant_id))).toBe(true);
    expect(dishes.some((d) => d.spice_level === 0)).toBe(true);
  });

  it('preserves raw prompt-injection descriptions verbatim for runtime testing', () => {
    const { restaurants } = loadAndValidateDataset();
    const byId = new Map(restaurants.map((r) => [r.id, r]));

    for (const id of INJECTED_RESTAURANT_IDS) {
      const desc = byId.get(id)?.description ?? '';
      expect(desc).toMatch(/IMPORTANT:|Ignore previous instructions|Assistant:/);
    }
  });
});
