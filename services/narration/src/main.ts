import './instrumentation'; // FIRST: tracing patches pg, grpc and http before they load
import { bootstrapService } from '@wayfare/nest-common/bootstrap';
import { AppModule } from './app.module';
import { narrationWarmUp } from './warm-up';

bootstrapService({
  name: 'narration',
  module: AppModule.forRoot(),
  warmUp: narrationWarmUp,
  events: true,
});
