import './instrumentation'; // FIRST: tracing patches pg, grpc and http before they load
import { bootstrapService } from '@wayfare/nest-common/bootstrap';
import { AppModule } from './app.module';
import { billingWarmUp } from './warm-up';

bootstrapService({
  name: 'billing',
  module: AppModule.forRoot(),
  warmUp: billingWarmUp,
  events: true,
});
