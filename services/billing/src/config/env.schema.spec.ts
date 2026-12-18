import { describe, expect, it } from 'vitest';
import { envSchema } from './env.schema';

const valid = {
  NODE_ENV: 'development',
  LOG_LEVEL: 'info',
  DATABASE_URL: 'postgresql://wayfare:wayfare@localhost:15436/wayfare_billing',
  NATS_URL: 'nats://localhost:14222',
  REDIS_URL: 'redis://localhost:16379',
  GRPC_URL: '0.0.0.0:20054',
  OPS_PORT: '3104',
  METRICS_PORT: '9104',
  CATALOG_GRPC_URL: 'localhost:20052',
  IDENTITY_GRPC_URL: 'localhost:20051',
  CONSOLE_URL: 'http://localhost:5173/',
  STRIPE_WEBHOOK_SECRET: 'whsec_local',
};

const parse = (over: Record<string, string>) => envSchema.parse({ ...valid, ...over });

describe('billing env schema', () => {
  it('runs in test mode without a key, and trims the console URL', () => {
    const env = parse({ STRIPE_SECRET_KEY: '' });
    expect(env.STRIPE_MODE).toBe('test');
    expect(env.STRIPE_SECRET_KEY).toBeUndefined();
    expect(env.CONSOLE_URL).toBe('http://localhost:5173');
  });

  it('takes the mode from the key: rk_test_ in test, rk_live_ in live, never sk_', () => {
    expect(parse({ STRIPE_SECRET_KEY: 'rk_test_abc' }).STRIPE_MODE).toBe('test');
    expect(parse({ STRIPE_MODE: 'live', STRIPE_SECRET_KEY: 'rk_live_abc' }).STRIPE_MODE).toBe(
      'live',
    );
    expect(() => parse({ STRIPE_SECRET_KEY: 'rk_live_abc' })).toThrow(/STRIPE_SECRET_KEY/);
    expect(() => parse({ STRIPE_MODE: 'live', STRIPE_SECRET_KEY: 'rk_test_abc' })).toThrow(
      /STRIPE_SECRET_KEY/,
    );
    expect(() => parse({ STRIPE_SECRET_KEY: 'sk_test_abc' })).toThrow(/never sk_/);
    expect(() => parse({ STRIPE_MODE: 'live' })).toThrow(/Required in live mode/);
  });

  it('waits 10 s then 60 s between webhook attempts, unless told otherwise', () => {
    expect(parse({}).WEBHOOK_RETRY_DELAYS_MS).toEqual([10_000, 60_000]);
    expect(parse({ WEBHOOK_RETRY_DELAYS_MS: '1000, 1000' }).WEBHOOK_RETRY_DELAYS_MS).toEqual([
      1_000, 1_000,
    ]);
    for (const bad of ['1000', '1000,1000,1000', '1000,soon', '-1,1000']) {
      expect(() => parse({ WEBHOOK_RETRY_DELAYS_MS: bad }), bad).toThrow();
    }
  });

  it('always needs the webhook secret', () => {
    expect(() => parse({ STRIPE_WEBHOOK_SECRET: '' })).toThrow(/STRIPE_WEBHOOK_SECRET/);
    expect(() => parse({ STRIPE_WEBHOOK_SECRET: 'not-a-secret' })).toThrow(/STRIPE_WEBHOOK_SECRET/);
  });

  it('talks to Stripe unless told fake, and refuses the fake in production', () => {
    expect(parse({}).PAYMENTS_PROVIDER).toBe('stripe');
    expect(parse({ PAYMENTS_PROVIDER: 'fake' }).PAYMENTS_PROVIDER).toBe('fake');
    expect(() => parse({ NODE_ENV: 'production', PAYMENTS_PROVIDER: 'fake' })).toThrow(
      /refused in production/,
    );
    // Stripe without a key keeps today's behaviour: the Stripe-backed owner routes answer 503.
    expect(parse({ PAYMENTS_PROVIDER: 'stripe', STRIPE_SECRET_KEY: '' }).STRIPE_SECRET_KEY).toBe(
      undefined,
    );
  });
});
