import type { PublicUser } from '@twiggy/shared';

declare global {
  namespace Express {
    interface Request {
      user?: PublicUser;
      tokenHash?: string;
    }
  }
}

export {};
