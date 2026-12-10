import type {
  ProviderHealth,
  SynthesisJobDetail,
  SynthesisJobSummary,
  VoiceCatalogue,
} from '@wayfare/contracts';
import {
  localizationTargetTypeProto,
  synthesisFailureReasonProto,
  synthesisJobStatusProto,
  synthesisStageProto,
  synthesisTaskStatusProto,
  synthesisTriggerProto,
} from '@wayfare/contracts/grpc';
import { instantOrNull, servedLanguage } from '@wayfare/contracts';
import type { narrationGrpc } from '@wayfare/contracts/grpc';
import {
  fromOptionalProtoTimestamp,
  fromProtoTimestamp,
  responseProtoEnum,
} from '@wayfare/nest-common';
import type { ListJobsQueryDto } from './dto/admin-narration.dto';

/** A job as the monitor shows it. */
export function toSynthesisJobSummary(
  job: narrationGrpc.SynthesisJob | undefined,
): SynthesisJobSummary {
  if (job === undefined || job === null) throw new Error('narration answered without a job');
  return {
    id: job.id,
    targetType: responseProtoEnum(
      localizationTargetTypeProto,
      job.targetType,
      'narration',
      'targetType',
    ),
    targetId: job.targetId ?? null,
    trigger: responseProtoEnum(synthesisTriggerProto, job.trigger, 'narration', 'trigger'),
    sourceContentHash: job.sourceContentHash,
    requestedLangs: job.requestedLangs,
    includeAudio: job.includeAudio,
    priority: job.priority,
    status: responseProtoEnum(synthesisJobStatusProto, job.status, 'narration', 'status'),
    totalTasks: job.totalTasks,
    completedTasks: job.completedTasks,
    failedTasks: job.failedTasks,
    requestedByUserId: job.requestedByUserId ?? null,
    requestedByDeviceId: job.requestedByDeviceId ?? null,
    errorSummary: job.errorSummary ?? null,
    createdAt: fromProtoTimestamp(job.createdAt, 'createdAt').toISOString(),
    startedAt: instantOrNull(fromOptionalProtoTimestamp(job.startedAt, 'startedAt')),
    finishedAt: instantOrNull(fromOptionalProtoTimestamp(job.finishedAt, 'finishedAt')),
  };
}

/** A job with every task. */
export function toSynthesisJobDetail(response: narrationGrpc.GetJobResponse): SynthesisJobDetail {
  return {
    ...toSynthesisJobSummary(response.job),
    tasks: response.tasks.map((task) => ({
      id: task.id,
      lang: servedLanguage(task.lang, `synthesis task ${task.id}`),
      stage: responseProtoEnum(synthesisStageProto, task.stage, 'narration', 'stage'),
      status: responseProtoEnum(synthesisTaskStatusProto, task.status, 'narration', 'task status'),
      attempts: task.attempts,
      translationProvider: task.translationProvider ?? null,
      speechProvider: task.speechProvider ?? null,
      voiceId: task.voiceId ?? null,
      cacheKey: task.cacheKey ?? null,
      coalescedIntoTaskId: task.coalescedIntoTaskId ?? null,
      lastError: task.lastError ?? null,
      failureReason:
        task.failureReason === undefined
          ? null
          : responseProtoEnum(
              synthesisFailureReasonProto,
              task.failureReason,
              'narration',
              'failure reason',
            ),
      providerWaits: task.providerWaits,
      nextAttemptAt: instantOrNull(fromOptionalProtoTimestamp(task.nextAttemptAt, 'nextAttemptAt')),
      providerDownSince: instantOrNull(
        fromOptionalProtoTimestamp(task.providerDownSince, 'providerDownSince'),
      ),
      startedAt: instantOrNull(fromOptionalProtoTimestamp(task.startedAt, 'startedAt')),
      finishedAt: instantOrNull(fromOptionalProtoTimestamp(task.finishedAt, 'finishedAt')),
    })),
  };
}

/** One provider's health. */
export function toProviderHealth(provider: narrationGrpc.ProviderHealth): ProviderHealth {
  return {
    name: provider.name,
    role: provider.role === 'speech' ? 'speech' : 'translation',
    position: provider.position,
    breaker: provider.breaker === 'open' ? 'open' : 'closed',
    consecutiveFailures: provider.consecutiveFailures,
    errorRate: provider.errorRate,
    recentCalls: provider.recentCalls,
    coolingUntil: instantOrNull(fromOptionalProtoTimestamp(provider.coolingUntil, 'coolingUntil')),
    downSince: instantOrNull(fromOptionalProtoTimestamp(provider.downSince, 'downSince')),
    scope: 'process',
  };
}

/** One language's voices. */
export function toVoiceCatalogue(catalogue: narrationGrpc.VoiceCatalogue): VoiceCatalogue {
  return {
    lang: servedLanguage(catalogue.lang, 'the voice catalogue'),
    provider: catalogue.provider,
    pinnedVoiceId: catalogue.pinnedVoiceId ?? null,
    available: catalogue.available.map((voice) => ({
      id: voice.id,
      languageCode: voice.languageCode,
      gender: voice.gender ?? null,
    })),
  };
}

/** The `ListJobs` request. */
export function toListJobsRequest(query: ListJobsQueryDto): narrationGrpc.ListJobsRequest {
  return {
    page: { page: query.page, pageSize: query.pageSize, sort: query.sort },
    ...(query.status === undefined
      ? {}
      : { status: synthesisJobStatusProto.toProto(query.status) }),
    ...(query.targetType === undefined
      ? {}
      : { targetType: localizationTargetTypeProto.toProto(query.targetType) }),
    ...(query.targetId === undefined ? {} : { targetId: query.targetId }),
    ...(query.trigger === undefined
      ? {}
      : { trigger: synthesisTriggerProto.toProto(query.trigger) }),
  };
}
