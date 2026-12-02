
export type Page<T> = {
  items: T[];
  total: number;
  limit: number;
  offset: number;
};

export type RecordSummary = {
  id: number;

  workout_session_id: number | null;
  session_name: string | null;

  performed_at: string;

  available_minutes: number | null;
  duration_minutes: number | null;

  entry_count: number;

  program_slug: string | null;
  program_week: number | null;
  program_day: number | null;
};

export type RecordEntry = {
  id: number;

  exercise_id: number;
  exercise_name: string;

  set_number: number | null;
  reps: number | null;
  weight_kg: number | null;
  duration_seconds: number | null;
  distance_m: number | null;

  status: string;

  substituted_for_exercise_id: number | null;
  prescription_set_id: number | null;

  observation_type: string;
  load_basis: string | null;
  assistance_kg: number | null;
  is_user_modified: boolean;
};

export type RecordDetail = RecordSummary & {
  notes: string | null;
  entries: RecordEntry[];
};

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).toUpperCase();

/**
 * Total completed lifting volume.
 * Uses the same completed-only rule as the backend.
 */
export const volume = (record: RecordDetail) =>
  record.entries.reduce(
    (sum, entry) =>
      sum +
      (entry.status === "completed"
        ? (entry.reps ?? 0) * (entry.weight_kg ?? 0)
        : 0),
    0
  );

/**
 * Count completed entries in a workout.
 */
export const completedSets = (record: RecordDetail) =>
  record.entries.filter((entry) => entry.status === "completed").length;

/**
 * Count skipped entries in a workout.
 */
export const skippedSets = (record: RecordDetail) =>
  record.entries.filter((entry) => entry.status === "skipped").length;
