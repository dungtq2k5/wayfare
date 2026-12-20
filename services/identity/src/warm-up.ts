import { Logger } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { WARM_UP_ID, warmUpAccount, warmUpAnonymous } from '@wayfare/nest-common';
import type { WarmUpStep } from '@wayfare/nest-common';
import { AuthGrpcController } from './modules/auth/auth-grpc.controller';
import { UsersGrpcController } from './modules/users/users-grpc.controller';
import { PushSender } from './providers/push/push-sender';

/**
 * Identity's hot reads (`warmUp`): the gateway's token cutoff on every request, and `/users/me`;
 * and the push sender's first token (ADR 0068), whose failure is logged and never fails the boot.
 */
export function identityWarmUp(app: INestApplication): WarmUpStep[] {
  const auth = app.get(AuthGrpcController);
  const users = app.get(UsersGrpcController);
  const sender = app.get(PushSender);
  return [
    {
      name: 'token cutoff',
      run: () => auth.getTokenCutoff({ userId: WARM_UP_ID }, warmUpAnonymous()),
    },
    { name: 'me', run: () => users.getMe({}, warmUpAccount()) },
    {
      name: 'push sender',
      run: () =>
        sender.warm().catch((error: unknown) => {
          new Logger('WarmUp').warn(
            { kind: error instanceof Error ? error.name : 'unknown' },
            'push sender not warmed; its first send will be',
          );
        }),
    },
  ];
}
