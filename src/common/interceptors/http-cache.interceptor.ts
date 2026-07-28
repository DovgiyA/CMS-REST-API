import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { Observable, of, tap } from 'rxjs';
import { createHash } from 'crypto';
import { User } from '../../modules/users/entities/user.entity';

@Injectable()
export class HttpCacheInterceptor implements NestInterceptor {
  constructor(@Inject(CACHE_MANAGER) private readonly cacheManager: Cache) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const request = context.switchToHttp().getRequest<{
      method: string;
      url: string;
      query: Record<string, unknown>;
      user?: User;
    }>();

    if (request.method !== 'GET') {
      return next.handle();
    }

    const prefix = request.url.split('?')[0].replace(/\//g, ':');
    const userId = request.user?.id ?? 'anonymous';
    const raw = JSON.stringify({ query: request.query, userId });
    const key = `${prefix}:${createHash('md5').update(raw).digest('hex')}`;

    const cached = await this.cacheManager.get(key);
    if (cached) {
      return of(cached);
    }

    return next.handle().pipe(
      tap((data) => {
        void this.cacheManager.set(key, data);
      }),
    );
  }
}
