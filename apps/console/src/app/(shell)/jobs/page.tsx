import { denial } from '../../../server/guard';
import { ScheduledJobs } from '../../../system/scheduled-jobs';

/** Scheduled jobs (round 41's J1–J7). */
export default async function ScheduledJobsPage() {
  return (await denial('/jobs')) ?? <ScheduledJobs />;
}
