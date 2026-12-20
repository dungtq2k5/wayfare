import { ConfigService } from '@nestjs/config';
import { Transport } from '@nestjs/microservices';
import type { ClientsProviderAsyncOptions, GrpcOptions } from '@nestjs/microservices';
import { GRPC_PACKAGES } from '@wayfare/contracts';
import { GRPC_LOADER_OPTIONS, protoPaths } from './proto';

/** A service another one calls over gRPC. */
export type GrpcPeer = Exclude<keyof typeof GRPC_PACKAGES, 'health' | 'jobs'>;

/** The env variable holding a peer's address: `CATALOG_GRPC_URL` for `catalog`. */
export const grpcUrlKey = (peer: GrpcPeer): string => `${peer.toUpperCase()}_GRPC_URL`;

/** A peer's client options: its package and protos, the address from config, the shared loader. */
export function grpcClientOptions(peer: GrpcPeer, url: string): GrpcOptions {
  return {
    transport: Transport.GRPC,
    options: {
      package: GRPC_PACKAGES[peer],
      protoPath: protoPaths(peer),
      url,
      loader: GRPC_LOADER_OPTIONS,
    },
  };
}

/**
 * One `ClientsModule.registerAsync` entry for a peer: `token` names the client, and its address is
 * the peer's `<PEER>_GRPC_URL`, which the service's env schema requires.
 */
export function grpcClient(token: string | symbol, peer: GrpcPeer): ClientsProviderAsyncOptions {
  return {
    name: token,
    inject: [ConfigService],
    useFactory: (config: ConfigService) =>
      grpcClientOptions(peer, config.getOrThrow<string>(grpcUrlKey(peer))),
  };
}

/**
 * A peer's `wayfare.jobs` client (api-endpoints-plan §13): every service serves its scheduled jobs
 * beside its own package, at the same `<PEER>_GRPC_URL`.
 */
export function grpcJobsClient(
  token: string | symbol,
  peer: GrpcPeer,
): ClientsProviderAsyncOptions {
  return {
    name: token,
    inject: [ConfigService],
    useFactory: (config: ConfigService): GrpcOptions => ({
      transport: Transport.GRPC,
      options: {
        package: GRPC_PACKAGES.jobs,
        protoPath: protoPaths('jobs'),
        url: config.getOrThrow<string>(grpcUrlKey(peer)),
        loader: GRPC_LOADER_OPTIONS,
      },
    }),
  };
}
