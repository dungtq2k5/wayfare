import { Logger } from '@nestjs/common';
import type { ProtoEnumBridge } from '@wayfare/contracts';
import { rpcError } from '../errors/rpc-error';

/**
 * The domain member for a REQUIRED proto enum field, or `INVALID_ARGUMENT` / `VALIDATION_FAILED`
 * with the field's JSON pointer (conventions §6.3). A non-zero value this build does not know is
 * logged at `warn` first — a newer peer is talking to us.
 */
export function requireProtoEnum<D extends string>(
  bridge: ProtoEnumBridge<D, number>,
  value: number | null | undefined,
  path: string,
  logger: Pick<Logger, 'warn'> = new Logger('ProtoEnum'),
): D {
  const member = bridge.fromProto(value);
  if (member !== null) return member;
  if (value !== null && value !== undefined && value !== 0) {
    logger.warn(
      { protoEnum: bridge.name, value, path },
      'unknown proto enum value — is a newer peer talking to us?',
    );
  }
  throw rpcError('VALIDATION_FAILED', {
    issues: [{ path, code: 'invalid_value' }],
  });
}

/**
 * The domain member for a proto enum in a PEER'S ANSWER. Unlike `requireProtoEnum` (a request we
 * refuse with `VALIDATION_FAILED`), an answer we can't read is our server's fault: a plain `Error`,
 * which the error filter turns into a 500, naming the peer and the field.
 */
export function responseProtoEnum<D extends string>(
  bridge: Pick<ProtoEnumBridge<D, number>, 'fromProto'>,
  value: number | null | undefined,
  peer: string,
  field: string,
): D {
  const member = bridge.fromProto(value);
  if (member === null) throw new Error(`${peer} sent an unknown ${field}: ${String(value)}`);
  return member;
}
