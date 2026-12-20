import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { IdentityConfig } from '../../config/env.schema';
import { FakePushSender } from '../../providers/push/fake.push-sender';
import { FcmPushSender } from '../../providers/push/fcm.push-sender';
import { PushSender } from '../../providers/push/push-sender';
import { PushService } from './push.service';

/** Pushes (ADR 0068): FCM when configured, otherwise the fake sender, which records. */
@Global()
@Module({
  providers: [
    {
      provide: PushSender,
      inject: [ConfigService],
      useFactory: (config: IdentityConfig): PushSender => {
        const projectId = config.get('FCM_PROJECT_ID', { infer: true });
        const keyFile = config.get('FCM_SERVICE_ACCOUNT_JSON', { infer: true });
        return projectId === undefined || keyFile === undefined
          ? new FakePushSender()
          : new FcmPushSender(projectId, keyFile);
      },
    },
    PushService,
  ],
  exports: [PushService],
})
export class PushModule {}
