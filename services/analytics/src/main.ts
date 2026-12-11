import './instrumentation'; // FIRST: tracing patches pg, grpc and http before they load
import { bootstrapService } from '@wayfare/nest-common/bootstrap';
import { AppModule } from './app.module';
import { analyticsWarmUp } from './warm-up';

bootstrapService({
  name: 'analytics',
  module: AppModule.forRoot(),
  warmUp: analyticsWarmUp,
  events: false,
});
