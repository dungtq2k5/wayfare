import './instrumentation'; // FIRST: tracing patches pg, grpc and http before they load
import { bootstrapService } from '@wayfare/nest-common/bootstrap';
import { AppModule } from './app.module';
import { catalogWarmUp } from './warm-up';

bootstrapService({
  name: 'catalog',
  module: AppModule.forRoot(),
  warmUp: catalogWarmUp,
  events: true,
});
