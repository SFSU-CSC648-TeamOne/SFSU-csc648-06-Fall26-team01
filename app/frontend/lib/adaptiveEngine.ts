
import { api } from "./auth";

/*Program baselines*/

export type BaselineResult = {
  exercise_id: string;
  value: number;
  load_kg: number | null;
};

export type ProgramBaseline = {
  id: number;
  program_slug: string;
  attempt_id: string;
  results: BaselineResult[];
  created_at: string;
};

export type BaselineTest = {
  id: string;
  name: string;
  metric: "reps" | "seconds";
  weighted: boolean;
};

export type CreateBaselineRequest = {
  program_slug: "bw" | "ldw";
  results: BaselineResult[];
};

/*Planned prescriptions */

export type PlannedPrescription = {
  id: number;
  program_instance_id: number | null;
  program_slug: string;
  program_week: number;
  program_day: number;
  set_count: number;
  engine_version: string;
};

/*Individual adaptation recommendations */

export type AdaptationDecision = {
  action:
    | "insufficient_data"
    | "maintain"
    | "progress"
    | "review_regression"
    | "reassess";

  confidence:
    | "insufficient"
    | "preliminary"
    | "robust";

  observation_count: number;
  change_pct: number | null;
  reason: string;
};

export type ProgressionProposal = {
  adjustment_type:
    | "reps"
    | "duration"
    | "weight"
    | "assistance"
    | "none";

  previous_value: number | null;
  proposed_value: number | null;
  requires_approval: boolean;
  reason: string;
};

export type PrescriptionSetAdaptation = {
  prescription_set_id: number;
  exercise_id: number;
  set_number: number;
  decision: AdaptationDecision;
  proposal: ProgressionProposal;
};

export type PrescriptionAdaptationResponse = {
  prescription_id: number;
  user_id: number;
  program_slug: string;
  program_week: number;
  program_day: number;
  source_engine_version: string;
  proposal_engine_version: string;
  status: "proposed";
  sets: PrescriptionSetAdaptation[];
};

/*Individual adaptation approval*/

export type ApprovedAdjustmentRequest = {
  prescription_set_id: number;
  adjustment_type: "reps" | "duration" | "weight";
  expected_previous_value: number;
  expected_proposed_value: number;
};

export type ApproveAdaptationsRequest = {
  approvals: ApprovedAdjustmentRequest[];
};

export type AppliedAdjustment = {
  prescription_set_id: number;
  adjustment_type: "reps" | "duration" | "weight";
  applied_value: number;
};

export type ApproveAdaptationsResponse = {
  prescription_id: number;
  status: "updated";
  updated_set_count: number;
  updated_sets: AppliedAdjustment[];
};

/*Program-wide adaptation preview*/

export type ProgramAdaptationPreviewRequest = {
  prescription_id: number;
  prescription_set_id: number;
  adjustment_type: "reps" | "duration" | "weight";
  previous_value: number;
  approved_value: number;
};

export type ProgramAdaptationCandidate = {
  prescription_id: number;
  prescription_set_id: number;
  program_week: number;
  program_day: number;
  exercise_id: number;
  set_number: number;
  adjustment_type: "reps" | "duration" | "weight";
  phase_type: "training";
  current_value: number;
  proposed_value: number;
  requires_program_phase_review: true;
  status: "review_required";
};

export type ProgramAdaptationExcluded = {
  prescription_id: number;
  program_week: number;
  program_day: number;
  reason:
    | "phase_unclassified"
    | "deload_protected"
    | "assessment_protected"
    | "phase_not_eligible"
    | "workout_history_exists"
    | "missing_matching_set"
    | "ambiguous_matching_sets"
    | "set_has_recorded_performance"
    | "target_metric_missing"
    | "proposed_target_invalid";
};

export type ProgramAdaptationPreviewResponse = {
  user_id: number;
  program_instance_id: number | null;
  source_approval_id: number;
  program_slug: string;
  source_baseline_id: number | null;
  source_prescription_id: number;
  source_prescription_set_id: number;
  adjustment_type: "reps" | "duration" | "weight";
  original_value: number;
  approved_value: number;
  delta: number;
  status: "review_required";
  candidates: ProgramAdaptationCandidate[];
  excluded: ProgramAdaptationExcluded[];
  database_modified: false;
};

/*Program-wide adaptation approval*/

export type SelectedProgramAdjustment = {
  prescription_set_id: number;
  expected_previous_value: number;
  expected_proposed_value: number;
};

export type ApplyProgramAdaptationsRequest = {
  source_approval_id: number;
  request_key: string;
  selections: SelectedProgramAdjustment[];
};

export type AppliedProgramAdjustment = {
  prescription_set_id: number;
  adjustment_type: "reps" | "duration" | "weight";
  previous_value: number;
  applied_value: number;
};

export type ApplyProgramAdaptationsResponse = {
  program_instance_id: number;
  program_adaptation_approval_id: number;
  source_approval_id: number;
  status: "updated" | "already_applied";
  updated_set_count: number;
  updated_sets: AppliedProgramAdjustment[];
};

/*API functions */

/**
 * Retrieve the required assessment exercises.
 */
export function getBaselineTests(program: "bw" | "ldw") {
  return api<BaselineTest[]>(
    `/program-baselines/tests?program=${encodeURIComponent(program)}`
  );
}

/**
 * Retrieve the user's latest assessment for a program.
 */
export function getLatestBaseline(program: "bw" | "ldw") {
  return api<ProgramBaseline | null>(
    `/program-baselines/latest?program=${encodeURIComponent(program)}`
  );
}

/**
 * Save a completed assessment.
 */
export function createBaseline(body: CreateBaselineRequest) {
  return api<ProgramBaseline>("/program-baselines", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/**
 * Retrieve the user's planned prescriptions.
 */
export function getPlannedPrescriptions(program?: string) {
  const query = program
    ? `?program=${encodeURIComponent(program)}`
    : "";

  return api<PlannedPrescription[]>(
    `/adaptations/planned-prescriptions${query}`
  );
}

/**
 * Retrieve adaptation recommendations for one prescription.
 */
export function getPrescriptionAdaptations(prescriptionId: number) {
  if (!Number.isInteger(prescriptionId) || prescriptionId <= 0) {
    throw new Error("A valid prescription ID is required.");
  }

  return api<PrescriptionAdaptationResponse>(
    `/adaptations/prescriptions/${prescriptionId}`
  );
}

/**
 * Approve selected individual prescription adjustments.
 */
export function approvePrescriptionAdaptations(
  prescriptionId: number,
  body: ApproveAdaptationsRequest
) {
  if (!Number.isInteger(prescriptionId) || prescriptionId <= 0) {
    throw new Error("A valid prescription ID is required.");
  }

  if (body.approvals.length === 0) {
    throw new Error("Select at least one adjustment.");
  }

  return api<ApproveAdaptationsResponse>(
    `/adaptations/prescriptions/${prescriptionId}/approve`,
    {
      method: "POST",
      body: JSON.stringify(body),
    }
  );
}

/**
 * Preview program-wide propagation of an approved adjustment.
 */
export function previewProgramAdaptations(
  programInstanceId: number,
  body: ProgramAdaptationPreviewRequest
) {
  if (!Number.isInteger(programInstanceId) || programInstanceId <= 0) {
    throw new Error("A valid program enrollment ID is required.");
  }

  return api<ProgramAdaptationPreviewResponse>(
    `/adaptations/program-instances/${programInstanceId}/preview`,
    {
      method: "POST",
      body: JSON.stringify(body),
    }
  );
}

/**
 * Apply explicitly selected program-wide adjustments.
 */
export function applyProgramAdaptations(
  programInstanceId: number,
  body: ApplyProgramAdaptationsRequest
) {
  if (!Number.isInteger(programInstanceId) || programInstanceId <= 0) {
    throw new Error("A valid program enrollment ID is required.");
  }

  if (body.selections.length === 0) {
    throw new Error("Select at least one future prescription set.");
  }

  return api<ApplyProgramAdaptationsResponse>(
    `/adaptations/program-instances/${programInstanceId}/approve`,
    {
      method: "POST",
      body: JSON.stringify(body),
    }
  );
}
