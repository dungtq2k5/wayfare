import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { catalogGrpc } from '@wayfare/contracts/grpc';
import { GrpcServiceCaller } from '@wayfare/nest-common';

/** Injection token for catalog's gRPC connection. */
export const CATALOG_GRPC = Symbol('CATALOG_GRPC');

/** catalog as identity calls it (ADR 0068): one caller per stub, proto types only. */
@Injectable()
export class CatalogServiceGrpcClient implements OnModuleInit {
  readonly offline: GrpcServiceCaller<catalogGrpc.OfflineServiceClient>;

  constructor(@Inject(CATALOG_GRPC) grpc: ClientGrpc) {
    this.offline = new GrpcServiceCaller(grpc, catalogGrpc.OFFLINE_SERVICE_NAME);
  }

  onModuleInit(): void {
    this.offline.init();
  }
}
