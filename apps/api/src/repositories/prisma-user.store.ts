import type { PrismaClient } from '@prisma/client';
import { PUBLIC_USER_SELECT } from '../services/user-projection.js';
import type {
  AuthTokenWithUserRow,
  CreateAuthTokenData,
  CreateUserData,
  UpdateUserData,
  UserStore,
} from './user.store.js';

export function createPrismaUserStore(prisma: PrismaClient): UserStore {
  return {
    async createUser(data: CreateUserData) {
      return prisma.user.create({
        data,
        select: PUBLIC_USER_SELECT,
      });
    },

    async findUserForLoginByEmail(email: string) {
      return prisma.user.findUnique({
        where: { email },
        select: {
          ...PUBLIC_USER_SELECT,
          passwordHash: true,
        },
      });
    },

    async findPublicUserById(userId: string) {
      return prisma.user.findUnique({
        where: { id: userId },
        select: PUBLIC_USER_SELECT,
      });
    },

    async updatePublicUserById(userId: string, data: UpdateUserData) {
      const existing = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true },
      });
      if (!existing) {
        return null;
      }

      return prisma.user.update({
        where: { id: userId },
        data,
        select: PUBLIC_USER_SELECT,
      });
    },

    async createAuthToken(data: CreateAuthTokenData) {
      await prisma.authToken.create({
        data,
        select: { id: true },
      });
    },

    async findAuthTokenWithUser(tokenHash: string): Promise<AuthTokenWithUserRow | null> {
      return prisma.authToken.findUnique({
        where: { tokenHash },
        select: {
          tokenHash: true,
          expiresAt: true,
          revokedAt: true,
          user: { select: PUBLIC_USER_SELECT },
        },
      });
    },

    async revokeAuthToken(tokenHash: string, revokedAt: Date) {
      await prisma.authToken.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt },
      });
    },
  };
}
