import type { INestApplication } from '@nestjs/common';
import { warmUpAccount } from '@wayfare/nest-common';
import type { WarmUpStep } from '@wayfare/nest-common';
import { ReadsGrpcController } from './modules/reads/reads-grpc.controller';
import { DAY_MS } from '@wayfare/contracts';

/** Analytics' hot read (`warmUp`): the console's overview, its default 30 days. */
export function analyticsWarmUp(app: INestApplication): WarmUpStep[] {
  const reads = app.get(ReadsGrpcController);
  const day = (offset: number) => new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);
  return [
    {
      name: 'overview',
      run: () =>
        reads.getOverview({ range: { fromDay: day(-30), toDay: day(-1) } }, warmUpAccount()),
    },
  ];
}
