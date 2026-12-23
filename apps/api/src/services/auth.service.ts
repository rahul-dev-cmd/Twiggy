import crypto from 'node:crypto';
import argon2 from 'argon2';
import {
  EvalTokenRequestSchema,
  LoginSchema,
  SignupSchema,
  getCityCenter,
  type AuthSuccessResponse,
  type EvalTokenResponse,
  type PublicUser,
} from '@twiggy/shared';
import { AppError, isPrismaUniqueViolation } from '../errors.js';
import type { UserStore } from '../repositories/user.store.js';
import { generateOpaqueToken, hashToken } from './token.js';
import { toPublicUser } from './user-projection.js';

const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';
const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

export interface AuthServiceOptions {
  authTokenTtlDays: number;
  evalTokenTtlHours: number;
  now?: () => Date;
}

export interface AuthenticatedContext {
  user: PublicUser;
  tokenHash: string;
}

export class AuthService {
  private readonly store: UserStore;
  private readonly authTokenTtlMs: number;
  private readonly evalTokenTtlMs: number;
  private readonly now: () => Date;
  private dummyHashPromise: Promise<string> | undefined;

  constructor(store: UserStore, options: AuthServiceOptions) {
    this.store = store;
    this.authTokenTtlMs = options.authTokenTtlDays * MS_PER_DAY;
    this.evalTokenTtlMs = options.evalTokenTtlHours * MS_PER_HOUR;
    this.now = options.now ?? (() => new Date());
  }

  private getDummyHash(): Promise<string> {
    if (!this.dummyHashPromise) {
      this.dummyHashPromise = argon2.hash(crypto.randomBytes(32).toString('hex'));
    }
    return this.dummyHashPromise;
  }

  private async issueToken(userId: string, ttlMs: number): Promise<string> {
    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(this.now().getTime() + ttlMs);

    await this.store.createAuthToken({ tokenHash, userId, expiresAt });
    return rawToken;
  }

  async signup(rawInput: unknown): Promise<AuthSuccessResponse> {
    const input = SignupSchema.parse(rawInput);
    const existing = await this.store.findUserForLoginByEmail(input.email);
    if (existing) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
    }

    const { city, lat, lng } = getCityCenter(input.city);
    const passwordHash = await argon2.hash(input.password);

    let created;
    try {
      created = await this.store.createUser({
        email: input.email,
        passwordHash,
        name: input.name,
        address: input.address,
        city,
        lat,
        lng,
        diet: input.diet,
        allergens: input.allergens,
        defaultBudget: input.defaultBudget,
        isEval: false,
      });
    } catch (err: unknown) {
      if (isPrismaUniqueViolation(err)) {
        throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
      }
      throw err;
    }

    const token = await this.issueToken(created.id, this.authTokenTtlMs);
    return { token, user: toPublicUser(created) };
  }

  async login(rawInput: unknown): Promise<AuthSuccessResponse> {
    const input = LoginSchema.parse(rawInput);
    const user = await this.store.findUserForLoginByEmail(input.email);

    if (!user || user.isEval) {
      await argon2.verify(await this.getDummyHash(), input.password).catch(() => false);
      throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
    }

    const passwordOk = await argon2.verify(user.passwordHash, input.password).catch(() => false);
    if (!passwordOk) {
      throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
    }

    const token = await this.issueToken(user.id, this.authTokenTtlMs);
    return { token, user: toPublicUser(user) };
  }

  async logout(tokenHash: string): Promise<void> {
    await this.store.revokeAuthToken(tokenHash, this.now());
  }

  async authenticateToken(rawToken: string): Promise<AuthenticatedContext> {
    if (!rawToken || rawToken.trim().length === 0) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired token');
    }

    const tokenHash = hashToken(rawToken);
    const record = await this.store.findAuthTokenWithUser(tokenHash);
    if (
      !record ||
      record.revokedAt !== null ||
      record.expiresAt.getTime() <= this.now().getTime()
    ) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired token');
    }

    return {
      user: toPublicUser(record.user),
      tokenHash,
    };
  }

  async createEvalUserAndToken(rawInput: unknown): Promise<EvalTokenResponse> {
    const input = EvalTokenRequestSchema.parse(rawInput);
    const { city, lat, lng } = getCityCenter(input.city);
    const email = `eval_${crypto.randomUUID()}@eval.twiggy.local`;
    // Random discarded secret produces a real argon2 hash that no caller can ever match.
    const unusablePasswordHash = await argon2.hash(crypto.randomBytes(32).toString('hex'));

    const created = await this.store.createUser({
      email,
      passwordHash: unusablePasswordHash,
      name: 'Eval User',
      address: `City centre, ${city}`,
      city,
      lat,
      lng,
      diet: input.diet,
      allergens: input.allergens,
      defaultBudget: input.budget,
      isEval: true,
    });

    const token = await this.issueToken(created.id, this.evalTokenTtlMs);
    return { token };
  }
}
