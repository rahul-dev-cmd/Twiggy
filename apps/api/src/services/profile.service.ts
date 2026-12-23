import { UpdateProfileSchema, getCityCenter, type PublicUser } from '@twiggy/shared';
import { AppError } from '../errors.js';
import type { UpdateUserData, UserStore } from '../repositories/user.store.js';
import { toPublicUser } from './user-projection.js';

export class ProfileService {
  private readonly store: UserStore;

  constructor(store: UserStore) {
    this.store = store;
  }

  async getProfile(userId: string): Promise<PublicUser> {
    const row = await this.store.findPublicUserById(userId);
    if (!row) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }
    return toPublicUser(row);
  }

  async updateProfile(userId: string, rawInput: unknown): Promise<PublicUser> {
    const input = UpdateProfileSchema.parse(rawInput);
    const updateData: UpdateUserData = {};

    if (input.name !== undefined) {
      updateData.name = input.name;
    }
    if (input.address !== undefined) {
      updateData.address = input.address;
    }
    if (input.diet !== undefined) {
      updateData.diet = input.diet;
    }
    if (input.allergens !== undefined) {
      updateData.allergens = input.allergens;
    }
    if (input.defaultBudget !== undefined) {
      updateData.defaultBudget = input.defaultBudget;
    }
    if (input.city !== undefined) {
      const { city, lat, lng } = getCityCenter(input.city);
      updateData.city = city;
      updateData.lat = lat;
      updateData.lng = lng;
    }

    const updated = await this.store.updatePublicUserById(userId, updateData);
    if (!updated) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }
    return toPublicUser(updated);
  }
}
