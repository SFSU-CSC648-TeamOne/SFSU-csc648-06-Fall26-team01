
export type SetStatus = "completed" | "skipped" | "substituted";

export type LoadBasis =
  | "none"
  | "bodyweight"
  | "external"
  | "added"
  | "assisted"
  | string;

export type ObservationType = string;

export type PerformanceSet = {
  exercise_id: number;
  set_number: number;

  reps: number | null;
  weight_kg?: number | null;
  duration_seconds?: number | null;
  distance_m?: number | null;

  status: SetStatus;

  substituted_for_exercise_id?: number | null;

  prescription_set_id?: number | null;

  observation_type?: ObservationType;
  load_basis?: LoadBasis | null;
  assistance_kg?: number | null;

  is_user_modified?: boolean;
};

export type WorkoutSubmission = {
  workout_session_id?: number | null;

  performed_at?: string | null;
  available_minutes?: number | null;
  duration_minutes?: number | null;
  notes?: string | null;

  program_slug?: string | null;
  program_week?: number | null;
  program_day?: number | null;

  entries: PerformanceSet[];
};

export type PrescriptionTarget = {
  id?: number;
  prescription_set_id?: number;

  exercise_id: number;
  set_number: number;

  target_reps: number | null;
  target_weight_kg: number | null;
  target_duration_seconds: number | null;

  load_basis?: LoadBasis | null;
  is_optional?: boolean;
};

export type WorkoutExercise = {
  id: number;
  exercise_id: number;
  name: string;
  position: number;
  role: string;
  droppable: boolean;
  sets: number | null;
  reps: number | null;
  minutes: number;
  equipment: string[];
  primary_muscles: string[];
  model_url?: string | null;
  video_url?: string | null;
};
