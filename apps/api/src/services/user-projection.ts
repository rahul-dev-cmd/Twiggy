import {
  AllergenSchema,
  CitySchema,
  DietSchema,
  type Allergen,
  type City,
  type Diet,
  type PublicUser,
} from '@twiggy/shared';

export const PUBLIC_USER_SELECT = {
  id: true,
  email: true,
  name: true,
  address: true,
  city: true,
  lat: true,
  lng: true,
  diet: true,
  allergens: true,
  defaultBudget: true,
  isEval: true,
  createdAt: true,
  updatedAt: true,
} as const;

export interface PublicUserRow {
  id: string;
  email: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  defaultBudget: number | null;
  isEval: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserWithPasswordRow extends PublicUserRow {
  passwordHash: string;
}

export function toPublicUser(row: PublicUserRow): PublicUser {
  const city: City = CitySchema.parse(row.city);
  const diet: Diet = DietSchema.parse(row.diet);
  const allergens: Allergen[] = row.allergens.map((item) => AllergenSchema.parse(item));

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    address: row.address,
    city,
    lat: row.lat,
    lng: row.lng,
    diet,
    allergens,
    defaultBudget: row.defaultBudget,
    isEval: row.isEval,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
