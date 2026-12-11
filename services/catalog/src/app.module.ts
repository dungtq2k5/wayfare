import { resolve } from 'node:path';
import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createConfigModule,
  createLoggerModuleAsync,
  createSchemaCheck,
  JobScheduler,
  JobsModule as SchedulerModule,
  NatsClient,
  OpsModule,
  outboxPruneJob,
  packageRoot,
  processedEventsPruneJob,
} from '@wayfare/nest-common';
import { envSchema } from './config/env.schema';
import type { CatalogConfig } from './config/env.schema';
import { AreasModule } from './modules/areas/areas.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { JobsModule, SCHEDULED_JOBS } from './modules/jobs/jobs.module';
import { MapPacksPruneJob } from './modules/jobs/map-packs-prune.job';
import { OfflineSnapshotsPruneJob } from './modules/jobs/offline-snapshots-prune.job';
import { MapPacksModule } from './modules/map-packs/map-packs.module';
import { OfflineModule } from './modules/offline/offline.module';
import { FavoritesModule } from './modules/favorites/favorites.module';
import { DeviceClaimedConsumer } from './modules/device-claimed/device-claimed.consumer';
import { DeviceClaimedModule } from './modules/device-claimed/device-claimed.module';
import { DeviceForgottenConsumer } from './modules/device-forgotten/device-forgotten.consumer';
import { DeviceForgottenModule } from './modules/device-forgotten/device-forgotten.module';
import { PendingUploadsReapJob } from './modules/jobs/pending-uploads-reap.job';
import { PhotoObjectsCleanupJob } from './modules/jobs/photo-objects-cleanup.job';
import { LocalizationFailedConsumer } from './modules/localization-failed/localization-failed.consumer';
import { LocalizationFailedModule } from './modules/localization-failed/localization-failed.module';
import { LocalizationReadyConsumer } from './modules/localization-ready/localization-ready.consumer';
import { LocalizationReadyModule } from './modules/localization-ready/localization-ready.module';
import { LocalizationSourcesModule } from './modules/localization-sources/localization-sources.module';
import { BoostsChangedConsumer } from './modules/boosts-changed/boosts-changed.consumer';
import { BoostsChangedModule } from './modules/boosts-changed/boosts-changed.module';
import { EntitlementsChangedConsumer } from './modules/entitlements-changed/entitlements-changed.consumer';
import { EntitlementsChangedModule } from './modules/entitlements-changed/entitlements-changed.module';
import { FramesModule } from './modules/frames/frames.module';
import { OwnerPlacesModule } from './modules/owner-places/owner-places.module';
import { SubmissionReviewModule } from './modules/submission-review/submission-review.module';
import { SubmissionsModule } from './modules/submissions/submissions.module';
import { CONSUMERS, EventSpine, OutboxModule, SERVICE_NAME } from './modules/outbox/outbox.module';
import { PlaceQueriesModule } from './modules/place-queries/place-queries.module';
import { PlacesModule } from './modules/places/places.module';
import { TourQueriesModule } from './modules/tour-queries/tour-queries.module';
import { ToursModule } from './modules/tours/tours.module';
import { InsightsModule } from './modules/insights/insights.module';
import { PrismaModule } from './modules/prisma/prisma.module';
import { PrismaService } from './modules/prisma/prisma.service';
import { SystemCatalogModule } from './modules/system-catalog/system-catalog.module';
import { TaxonomyAdminModule } from './modules/taxonomy-admin/taxonomy-admin.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { UserErasedConsumer } from './modules/user-erased/user-erased.consumer';
import { UserErasedModule } from './modules/user-erased/user-erased.module';
import { STORAGE_PROVIDER } from '@wayfare/nest-common/storage';
import type { StorageProvider } from '@wayfare/nest-common/storage';

const ROOT = packageRoot(__dirname);

/** catalog's root module — a hybrid app: gRPC plus HTTP ops routes (api-endpoints-plan §13). */
@Module({})
export class AppModule {
  /**
   * `env` is for tests only: validate exactly that object, ignoring `.env` and `process.env`.
   * `jobs: false` schedules nothing and starts no worker; `schema` points the boot check elsewhere.
   */
  static forRoot(
    options: {
      env?: Readonly<Record<string, string | undefined>>;
      jobs?: boolean;
      schema?: { migrationsDir?: string; expectedObjectsPath?: string };
    } = {},
  ): DynamicModule {
    return {
      module: AppModule,
      imports: [
        createConfigModule('catalog', envSchema, { source: options.env }),
        createLoggerModuleAsync(),
        PrismaModule,
        OutboxModule,
        FramesModule,
        SystemCatalogModule,
        AreasModule,
        CategoriesModule,
        TaxonomyAdminModule,
        MapPacksModule,
        OfflineModule,
        FavoritesModule,
        UploadsModule,
        PlacesModule,
        ToursModule,
        TourQueriesModule,
        SubmissionsModule,
        SubmissionReviewModule,
        OwnerPlacesModule,
        PlaceQueriesModule,
        InsightsModule,
        LocalizationReadyModule,
        LocalizationFailedModule,
        EntitlementsChangedModule,
        BoostsChangedModule,
        UserErasedModule,
        DeviceClaimedModule,
        DeviceForgottenModule,
        LocalizationSourcesModule,
        SchedulerModule.forRootAsync({
          imports: [JobsModule],
          inject: [
            ConfigService,
            PrismaService,
            PendingUploadsReapJob,
            PhotoObjectsCleanupJob,
            MapPacksPruneJob,
            OfflineSnapshotsPruneJob,
          ],
          useFactory: (
            config: CatalogConfig,
            prisma: PrismaService,
            reap: PendingUploadsReapJob,
            cleanup: PhotoObjectsCleanupJob,
            packs: MapPacksPruneJob,
            snapshots: OfflineSnapshotsPruneJob,
          ) => ({
            service: SERVICE_NAME,
            redisUrl: config.get('REDIS_URL', { infer: true }),
            db: prisma,
            jobs: [
              reap,
              cleanup,
              packs,
              snapshots,
              outboxPruneJob(prisma),
              processedEventsPruneJob(prisma),
            ],
            expected: SCHEDULED_JOBS,
            enabled: options.jobs ?? true,
          }),
        }),
        OpsModule.forRootAsync({
          grpcHealth: true,
          // Readiness: this service's own dependencies — database, NATS, Redis, storage.
          imports: [UploadsModule],
          inject: [ConfigService, PrismaService, NatsClient, JobScheduler, STORAGE_PROVIDER],
          useFactory: (
            config: CatalogConfig,
            prisma: PrismaService,
            nats: NatsClient,
            jobs: JobScheduler,
            storage: StorageProvider,
          ) => ({
            version: {
              service: SERVICE_NAME,
              version: config.get('APP_VERSION', { infer: true }),
              gitSha: config.get('GIT_SHA', { infer: true }),
              builtAt: config.get('BUILT_AT', { infer: true }),
            },
            checks: [
              prisma.readinessCheck(),
              nats.readinessCheck(),
              jobs.readinessCheck(),
              storage.readinessCheck(),
            ],
          }),
        }),
      ],
      providers: [
        // Refuses to boot on an undeployed database, before any bootstrap hook (conventions §8.1).
        ...createSchemaCheck({
          service: SERVICE_NAME,
          prismaToken: PrismaService,
          migrationsDir: options.schema?.migrationsDir ?? resolve(ROOT, 'prisma/migrations'),
          expectedObjectsPath:
            options.schema?.expectedObjectsPath ??
            resolve(ROOT, 'prisma/sql/expected-objects.json'),
        }),
        EventSpine,
        {
          provide: CONSUMERS,
          inject: [
            LocalizationReadyConsumer,
            LocalizationFailedConsumer,
            EntitlementsChangedConsumer,
            UserErasedConsumer,
            DeviceClaimedConsumer,
            DeviceForgottenConsumer,
            BoostsChangedConsumer,
          ],
          useFactory: (
            ready: LocalizationReadyConsumer,
            failed: LocalizationFailedConsumer,
            entitlements: EntitlementsChangedConsumer,
            erased: UserErasedConsumer,
            claimed: DeviceClaimedConsumer,
            forgotten: DeviceForgottenConsumer,
            boosts: BoostsChangedConsumer,
          ) => [ready, failed, entitlements, erased, claimed, forgotten, boosts],
        },
      ],
    };
  }
}
