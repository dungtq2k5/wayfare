import { SynthesisJobStatus } from '@wayfare/contracts';
import type { SynthesisTaskStatus } from '@wayfare/contracts';
import type { JobTone } from '@wayfare/ui/content';

/** A job's status as the API sends it: the contracts enum's values. */
type JobStatus = `${SynthesisJobStatus}`;

const JOB_TONES: Record<JobStatus, JobTone> = {
  QUEUED: 'queued',
  RUNNING: 'running',
  PAUSED: 'paused',
  COMPLETED: 'done',
  PARTIALLY_FAILED: 'partial',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  SUPERSEDED: 'superseded',
};

export const jobTone = (status: JobStatus): JobTone => JOB_TONES[status];

const FINISHED: ReadonlySet<string> = new Set([
  SynthesisJobStatus.COMPLETED,
  SynthesisJobStatus.PARTIALLY_FAILED,
  SynthesisJobStatus.FAILED,
  SynthesisJobStatus.CANCELLED,
  SynthesisJobStatus.SUPERSEDED,
]);

/** A job that has finished one way or another: no control applies any more. */
export const isFinished = (status: JobStatus): boolean => FINISHED.has(status);

/** The controls a job's state allows (J3): each shown only when it applies. */
export function controlsFor(
  status: JobStatus,
  failedTasks: number,
): ('pause' | 'resume' | 'retry' | 'cancel')[] {
  const controls: ('pause' | 'resume' | 'retry' | 'cancel')[] = [];
  if (status === 'QUEUED' || status === 'RUNNING') controls.push('pause');
  if (status === 'PAUSED') controls.push('resume');
  if (failedTasks > 0) controls.push('retry');
  if (!isFinished(status)) controls.push('cancel');
  return controls;
}

/** A task's tone: a queued task waiting for a provider is *Waiting*, never stuck (J2). */
export function taskTone(status: `${SynthesisTaskStatus}`, waitingForProvider: boolean): JobTone {
  if (status === 'QUEUED') return waitingForProvider ? 'waiting' : 'queued';
  if (status === 'SUCCEEDED') return 'done';
  if (status === 'COALESCED') return 'superseded';
  return jobTone(status);
}
