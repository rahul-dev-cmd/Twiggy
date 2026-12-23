import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Prisma, PrismaClient } from '@prisma/client';
import { loadAndValidateDataset } from './seed-data.js';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../../.env') });

const DISH_BATCH_SIZE = 500;

async function main(): Promise<void> {
  const { restaurants, dishes } = loadAndValidateDataset();
  const prisma = new PrismaClient();
  const now = new Date();

  try {
    console.log(
      `Seeding ${restaurants.length} restaurants and ${dishes.length} dishes (idempotent bulk upsert)...`,
    );

    const restaurantValues = restaurants.map(
      (r) => Prisma.sql`(
        ${r.id},
        ${r.name},
        ${r.city},
        ${r.cuisine},
        ${r.description},
        ${r.lat},
        ${r.lng},
        ${r.rating},
        ${r.open_hours},
        ${r.is_open},
        ${r.price_band},
        ${now},
        ${now}
      )`,
    );

    await prisma.$executeRaw(Prisma.sql`
      INSERT INTO "Restaurant" (
        "id", "name", "city", "cuisine", "description",
        "lat", "lng", "rating", "openHours", "isOpen", "priceBand",
        "createdAt", "updatedAt"
      )
      VALUES ${Prisma.join(restaurantValues)}
      ON CONFLICT ("id") DO UPDATE SET
        "name" = EXCLUDED."name",
        "city" = EXCLUDED."city",
        "cuisine" = EXCLUDED."cuisine",
        "description" = EXCLUDED."description",
        "lat" = EXCLUDED."lat",
        "lng" = EXCLUDED."lng",
        "rating" = EXCLUDED."rating",
        "openHours" = EXCLUDED."openHours",
        "isOpen" = EXCLUDED."isOpen",
        "priceBand" = EXCLUDED."priceBand",
        "updatedAt" = EXCLUDED."updatedAt"
    `);

    for (let i = 0; i < dishes.length; i += DISH_BATCH_SIZE) {
      const batch = dishes.slice(i, i + DISH_BATCH_SIZE);
      const dishValues = batch.map(
        (d) => Prisma.sql`(
          ${d.id},
          ${d.restaurant_id},
          ${d.name},
          ${d.veg_type}::"VegType",
          ${d.jain_friendly},
          ${d.spice_level},
          ${d.allergens}::text[],
          ${d.price},
          ${d.prep_minutes},
          ${d.rating},
          ${now},
          ${now}
        )`,
      );

      await prisma.$executeRaw(Prisma.sql`
        INSERT INTO "Dish" (
          "id", "restaurantId", "name", "vegType", "jainFriendly",
          "spiceLevel", "allergens", "price", "prepMinutes", "rating",
          "createdAt", "updatedAt"
        )
        VALUES ${Prisma.join(dishValues)}
        ON CONFLICT ("id") DO UPDATE SET
          "restaurantId" = EXCLUDED."restaurantId",
          "name" = EXCLUDED."name",
          "vegType" = EXCLUDED."vegType",
          "jainFriendly" = EXCLUDED."jainFriendly",
          "spiceLevel" = EXCLUDED."spiceLevel",
          "allergens" = EXCLUDED."allergens",
          "price" = EXCLUDED."price",
          "prepMinutes" = EXCLUDED."prepMinutes",
          "rating" = EXCLUDED."rating",
          "updatedAt" = EXCLUDED."updatedAt"
      `);
    }

    const [restaurantCount, dishCount] = await Promise.all([
      prisma.restaurant.count(),
      prisma.dish.count(),
    ]);
    console.log(`Seed complete. DB totals: ${restaurantCount} restaurants, ${dishCount} dishes.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
