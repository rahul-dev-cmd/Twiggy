import crypto from 'node:crypto';
import type {
  AuthTokenWithUserRow,
  CreateAuthTokenData,
  CreateUserData,
  UpdateUserData,
  UserStore,
} from '../../src/repositories/user.store.js';
import type { PublicUserRow, UserWithPasswordRow } from '../../src/services/user-projection.js';

interface StoredUser {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: PublicUserRow['diet'];
  allergens: string[];
  defaultBudget: number | null;
  isEval: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredToken {
  tokenHash: string;
  userId: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

function toPublicRow(user: StoredUser): PublicUserRow {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    address: user.address,
    city: user.city,
    lat: user.lat,
    lng: user.lng,
    diet: user.diet,
    allergens: [...user.allergens],
    defaultBudget: user.defaultBudget,
    isEval: user.isEval,
    createdAt: new Date(user.createdAt),
    updatedAt: new Date(user.updatedAt),
  };
}

/**
 * Test-only in-memory UserStore that mirrors the Prisma schema constraints:
 * - User.email is unique (throws code 'P2002' on collision)
 * - AuthToken.tokenHash is unique (throws code 'P2002' on collision)
 * - Public projection never returns passwordHash
 *
 * Never import this module from production code.
 */
export function createInMemoryUserStore() {
  const usersById = new Map<string, StoredUser>();
  const userIdsByEmail = new Map<string, string>();
  const tokensByHash = new Map<string, StoredToken>();

  const store: UserStore = {
    async createUser(data: CreateUserData): Promise<PublicUserRow> {
      if (userIdsByEmail.has(data.email)) {
        throw Object.assign(new Error('Unique constraint failed on email'), { code: 'P2002' });
      }
      const now = new Date();
      const user: StoredUser = {
        id: crypto.randomUUID(),
        email: data.email,
        passwordHash: data.passwordHash,
        name: data.name,
        address: data.address,
        city: data.city,
        lat: data.lat,
        lng: data.lng,
        diet: data.diet,
        allergens: [...data.allergens],
        defaultBudget: data.defaultBudget,
        isEval: data.isEval,
        createdAt: now,
        updatedAt: now,
      };
      usersById.set(user.id, user);
      userIdsByEmail.set(user.email, user.id);
      return toPublicRow(user);
    },

    async findUserForLoginByEmail(email: string): Promise<UserWithPasswordRow | null> {
      const id = userIdsByEmail.get(email);
      if (!id) {
        return null;
      }
      const user = usersById.get(id);
      if (!user) {
        return null;
      }
      return {
        ...toPublicRow(user),
        passwordHash: user.passwordHash,
      };
    },

    async findPublicUserById(userId: string): Promise<PublicUserRow | null> {
      const user = usersById.get(userId);
      return user ? toPublicRow(user) : null;
    },

    async updatePublicUserById(
      userId: string,
      data: UpdateUserData,
    ): Promise<PublicUserRow | null> {
      const user = usersById.get(userId);
      if (!user) {
        return null;
      }
      if (data.name !== undefined) user.name = data.name;
      if (data.address !== undefined) user.address = data.address;
      if (data.city !== undefined) user.city = data.city;
      if (data.lat !== undefined) user.lat = data.lat;
      if (data.lng !== undefined) user.lng = data.lng;
      if (data.diet !== undefined) user.diet = data.diet;
      if (data.allergens !== undefined) user.allergens = [...data.allergens];
      if (data.defaultBudget !== undefined) user.defaultBudget = data.defaultBudget;
      user.updatedAt = new Date();
      return toPublicRow(user);
    },

    async createAuthToken(data: CreateAuthTokenData): Promise<void> {
      if (tokensByHash.has(data.tokenHash)) {
        throw Object.assign(new Error('Unique constraint failed on tokenHash'), { code: 'P2002' });
      }
      tokensByHash.set(data.tokenHash, {
        tokenHash: data.tokenHash,
        userId: data.userId,
        expiresAt: new Date(data.expiresAt),
        revokedAt: null,
      });
    },

    async findAuthTokenWithUser(tokenHash: string): Promise<AuthTokenWithUserRow | null> {
      const token = tokensByHash.get(tokenHash);
      if (!token) {
        return null;
      }
      const user = usersById.get(token.userId);
      if (!user) {
        return null;
      }
      return {
        tokenHash: token.tokenHash,
        expiresAt: new Date(token.expiresAt),
        revokedAt: token.revokedAt ? new Date(token.revokedAt) : null,
        user: toPublicRow(user),
      };
    },

    async revokeAuthToken(tokenHash: string, revokedAt: Date): Promise<void> {
      const token = tokensByHash.get(tokenHash);
      if (token && token.revokedAt === null) {
        token.revokedAt = new Date(revokedAt);
      }
    },
  };

  return {
    store,
    inspectUsers: () => [...usersById.values()],
    inspectTokens: () => [...tokensByHash.values()],
  };
}
