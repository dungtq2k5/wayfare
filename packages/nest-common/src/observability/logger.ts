import { RequestMethod } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import type { Params } from 'nestjs-pino';

/** The pino-backed Nest logger; `app.useLogger(app.get(PinoLogger))`. */
export { Logger as PinoLogger } from 'nestjs-pino';
import type { Request } from 'express';
import type { LogLevel } from '../config/env-fields';
import { requestIdOfActiveTrace } from './trace';

/**
 * Paths pino redacts — a backstop, not the mechanism: secrets must never be logged in the first
 * place (conventions §9.4).
 */
export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  // Request bodies that carry a claimed address or a link token (conventions §9.4).
  'req.body.email',
  'req.body.newEmail',
  'req.body.token',
  // The analytics id never meets the device id in a log line (ADR 0042): bodies aren't logged, and
  // this is the backstop.
  'req.body.analyticsDeviceId',
  '*.analyticsDeviceId',
  '*.newEmail',
  '*.revertToken',
  '*.password',
  '*.newPassword',
  '*.currentPassword',
  '*.passwordHash',
  '*.token',
  '*.refreshToken',
  '*.accessToken',
  '*.deviceSecret',
  '*.secret',
  '*.secretHash',
  '*.nationalId',
  // billing.staff.invited — the one event payload with a secret and an address (conventions §9.1).
  '*.inviteToken',
  '*.invitedEmail',
  '*.sellerName',
];

/** Options for `createLoggerModule`. */
export interface LoggerOptions {
  readonly level: LogLevel;
}

/** pino through nestjs-pino: JSON, trace ids on every line (via the OTel pino instrumentation). */
export function createLoggerModule(options: LoggerOptions): DynamicModule {
  return LoggerModule.forRoot(loggerParams(options.level));
}

/** The same logger, its level read from the service's `LOG_LEVEL` through `ConfigService`. */
export function createLoggerModuleAsync(): DynamicModule {
  return LoggerModule.forRootAsync({
    inject: [ConfigService],
    useFactory: (config: ConfigService<{ LOG_LEVEL: LogLevel }, true>) =>
      loggerParams(config.get('LOG_LEVEL', { infer: true })),
  });
}

/** Query parameters that carry a person's position: never written to a log (privacy §2). */
const POSITION_PARAMS = ['lat', 'lng'];

/** A serialized request without its position: `lat` and `lng` dropped from the URL and the query. */
export function withoutPosition<T extends { url?: string; query?: Record<string, unknown> }>(
  req: T,
): T {
  if (req.url?.includes('?')) {
    const [path, search] = req.url.split('?', 2) as [string, string];
    const params = new URLSearchParams(search);
    for (const name of POSITION_PARAMS) params.delete(name);
    const rest = params.toString();
    req.url = rest === '' ? path : `${path}?${rest}`;
  }
  if (req.query !== undefined) {
    req.query = Object.fromEntries(
      Object.entries(req.query).filter(([name]) => !POSITION_PARAMS.includes(name)),
    );
  }
  return req;
}

/** The HTTP logger's options: what a request line holds — never its body (conventions §9.4). */
export function loggerParams(level: LogLevel): Params {
  return {
    // Named wildcard: path-to-regexp v8 (Nest 11) rejects the bare '*' nestjs-pino defaults to.
    forRoutes: [{ path: '{*splat}', method: RequestMethod.ALL }],
    pinoHttp: {
      level,
      redact: { paths: LOG_REDACT_PATHS, censor: '[redacted]' },
      serializers: { req: withoutPosition },
      genReqId: () => requestIdOfActiveTrace(),
      autoLogging: { ignore: (req) => /^\/(health|metrics)/.test((req as Request).url ?? '') },
    },
  };
}
