import { Injectable, Inject } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';

@Injectable()
export class CacheInvalidationService {
  constructor(@Inject(CACHE_MANAGER) private readonly cacheManager: Cache) {}

  private async invalidateByPrefixes(prefixes: string[]): Promise<void> {
    const stores = (
      this.cacheManager as Cache & {
        stores?: Array<{ keys?: () => Promise<string[]> }>;
      }
    ).stores;

    const store = stores?.[0];
    if (!store?.keys) {
      await this.cacheManager.clear();
      return;
    }

    const keys = await store.keys();
    const matched = keys.filter((key) =>
      prefixes.some((prefix) => key.includes(prefix)),
    );

    await Promise.all(matched.map((key) => this.cacheManager.del(key)));
  }

  async invalidateTasksAndTags(): Promise<void> {
    await this.invalidateByPrefixes([':tasks', ':tags']);
  }
}
