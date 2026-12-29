import type { Stage, TrackedJob } from "../shared/types.ts";
export { STAGES } from "../shared/types.ts";
export type { Stage, TrackedJob } from "../shared/types.ts";

/** Move a job to a new stage and stamp the dates. Pure: returns a new object. */
export function moveStage(job: TrackedJob, stage: Stage, today: string): TrackedJob {
  return {
    ...job,
    stage,
    stageOn: today,
    appliedOn: stage === "Applied" && !job.appliedOn ? today : job.appliedOn,
  };
}
