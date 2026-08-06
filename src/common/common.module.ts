import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../modules/users/entities/user.entity';
import { AuthModule } from '../modules/auth/auth.module';
import { AuthGuard } from './guards/auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { CacheInvalidationService } from './services/cache-invalidation.service';
import { HttpCacheInterceptor } from './interceptors/http-cache.interceptor';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([User]), AuthModule],
  providers: [
    AuthGuard,
    RolesGuard,
    CacheInvalidationService,
    HttpCacheInterceptor,
  ],
  exports: [
    AuthGuard,
    RolesGuard,
    CacheInvalidationService,
    HttpCacheInterceptor,
    TypeOrmModule,
  ],
})
export class CommonModule {}
