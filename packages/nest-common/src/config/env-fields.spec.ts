import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { serviceEnvBase, zLogLevel, zNodeEnv, zOptionalEnv, zPort } from './env-fields';

describe('shared env fields', () => {
  it('requires NODE_ENV and refuses an unknown mode', () => {
    expect(zNodeEnv.safeParse(undefined).success).toBe(false);
    expect(zNodeEnv.safeParse('staging').success).toBe(false);
    expect(zNodeEnv.parse('production')).toBe('production');
  });

  it('defaults LOG_LEVEL to info', () => {
    expect(zLogLevel.parse(undefined)).toBe('info');
    expect(zLogLevel.safeParse('verbose').success).toBe(false);
  });

  it('coerces a port string and refuses values outside 1..65535', () => {
    expect(zPort.parse('3000')).toBe(3000);
    expect(zPort.safeParse('0').success).toBe(false);
    expect(zPort.safeParse('65536').success).toBe(false);
    expect(zPort.safeParse('80.5').success).toBe(false);
  });
});

describe('zOptionalEnv', () => {
  it('reads the empty value `.env.example` ships as unset, and checks any other', () => {
    const port = zOptionalEnv(zPort);
    expect(port.parse('')).toBeUndefined();
    expect(port.parse(undefined)).toBeUndefined();
    expect(port.parse('4000')).toBe(4000);
    expect(() => port.parse('0')).toThrow();
  });
});

describe('serviceEnvBase', () => {
  const base = z.object(serviceEnvBase);
  const required = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://db/x',
    REDIS_URL: 'redis://redis:6379',
    GRPC_URL: '0.0.0.0:50051',
    OPS_PORT: '3101',
    METRICS_PORT: '9101',
  };

  it('fills the build identity and the log level when unset', () => {
    expect(base.parse(required)).toEqual({
      ...required,
      OPS_PORT: 3101,
      METRICS_PORT: 9101,
      LOG_LEVEL: 'info',
      APP_VERSION: '0.0.0-dev',
      GIT_SHA: 'unknown',
      BUILT_AT: 'unknown',
    });
  });

  it('refuses a service with no database, Redis or ports', () => {
    for (const key of ['DATABASE_URL', 'REDIS_URL', 'GRPC_URL', 'OPS_PORT', 'METRICS_PORT']) {
      expect(base.safeParse({ ...required, [key]: undefined }).success, key).toBe(false);
    }
  });
});
