import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { grpcClient } from '@wayfare/nest-common';
import { CATALOG_GRPC, CatalogServiceGrpcClient } from './catalog-service-grpc.client';

/** identity's port to catalog, over its one connection (ADR 0068). */
@Module({
  imports: [ClientsModule.registerAsync([grpcClient(CATALOG_GRPC, 'catalog')])],
  providers: [CatalogServiceGrpcClient],
  exports: [CatalogServiceGrpcClient],
})
export class CatalogPortModule {}
