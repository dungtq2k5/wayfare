import { ConfigService } from '@nestjs/config';
import { Transport } from '@nestjs/microservices';
import { describe, expect, it } from 'vitest';
import { grpcClient, grpcUrlKey } from './grpc-client';
import { GRPC_LOADER_OPTIONS, protoPaths } from './proto';

describe('grpcClient', () => {
  it('names the client, and reads the peer’s package, protos and address', async () => {
    const entry = grpcClient('CATALOG_GRPC', 'catalog');
    expect(entry.name).toBe('CATALOG_GRPC');
    expect(entry.inject).toEqual([ConfigService]);
    const config = new ConfigService({ CATALOG_GRPC_URL: 'catalog:50052' });
    expect(await entry.useFactory!(config)).toEqual({
      transport: Transport.GRPC,
      options: {
        package: 'wayfare.catalog',
        protoPath: protoPaths('catalog'),
        url: 'catalog:50052',
        loader: GRPC_LOADER_OPTIONS,
      },
    });
  });

  it('refuses to build a client with no address', () => {
    expect(() => grpcClient('BILLING_GRPC', 'billing').useFactory!(new ConfigService({}))).toThrow(
      'BILLING_GRPC_URL',
    );
  });

  it('spells each peer’s variable as the env schemas do', () => {
    expect(
      ['identity', 'catalog', 'narration', 'billing', 'analytics'].map((p) =>
        grpcUrlKey(p as never),
      ),
    ).toEqual([
      'IDENTITY_GRPC_URL',
      'CATALOG_GRPC_URL',
      'NARRATION_GRPC_URL',
      'BILLING_GRPC_URL',
      'ANALYTICS_GRPC_URL',
    ]);
  });
});
