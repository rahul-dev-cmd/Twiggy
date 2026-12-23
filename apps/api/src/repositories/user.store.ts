import type { Allergen, City, Diet } from '@twiggy/shared';
import type { PublicUserRow, UserWithPasswordRow } from '../services/user-projection.js';

export interface CreateUserData {
  email: string;
  passwordHash: string;
  name: string;
  address: string;
  city: City;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: Allergen[];
  defaultBudget: number | null;
  isEval: boolean;
}

export interface UpdateUserData {
  name?: string;
  address?: string;
  city?: City;
  lat?: number;
  lng?: number;
  diet?: Diet;
  allergens?: Allergen[];
  defaultBudget?: number | null;
}

export interface CreateAuthTokenData {
  tokenHash: string;
  userId: string;
  expiresAt: Date;
}

export interface AuthTokenWithUserRow {
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  user: PublicUserRow;
}

export interface UserStore {
  createUser(data: CreateUserData): Promise<PublicUserRow>;
  findUserForLoginByEmail(email: string): Promise<UserWithPasswordRow | null>;
  findPublicUserById(userId: string): Promise<PublicUserRow | null>;
  updatePublicUserById(userId: string, data: UpdateUserData): Promise<PublicUserRow | null>;
  createAuthToken(data: CreateAuthTokenData): Promise<void>;
  findAuthTokenWithUser(tokenHash: string): Promise<AuthTokenWithUserRow | null>;
  revokeAuthToken(tokenHash: string, revokedAt: Date): Promise<void>;
}
