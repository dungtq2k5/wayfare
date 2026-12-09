import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { grpcClient } from '@wayfare/nest-common';
import { CATALOG_GRPC, CatalogServiceGrpcClient } from './catalog-service-grpc.client';

/** The one connection to catalog, shared by every route catalog backs. */
@Module({
  imports: [ClientsModule.registerAsync([grpcClient(CATALOG_GRPC, 'catalog')])],
  providers: [CatalogServiceGrpcClient],
  exports: [CatalogServiceGrpcClient],
})
export class CatalogModule {}
