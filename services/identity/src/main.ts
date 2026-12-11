import './instrumentation'; // FIRST: tracing patches pg, grpc and http before they load
import { bootstrapService } from '@wayfare/nest-common/bootstrap';
import { AppModule } from './app.module';
import { identityWarmUp } from './warm-up';

bootstrapService({
  name: 'identity',
  module: AppModule.forRoot(),
  warmUp: identityWarmUp,
  events: true,
});
