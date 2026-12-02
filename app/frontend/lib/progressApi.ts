import { api } from "./auth";

export type MovementGroupProgress = {
  id: number;
  name: string;
  change_pct: number | null;
  exercise_count: number;
  observation_count: number;
  confidence: "insufficient" | "preliminary" | "robust";
  explanation: string | null;
};

export type ProgressPoint = {
  date: string;
  prescribed: number | null;
  actual: number;
};

export type ExerciseTrend = {
  exercise_id: number;
  observation_type: "training" | "benchmark";
  set_number: number;
  metric: "reps" | "seconds";
  load_basis: string;
  weight_kg: number | null;
  assistance_kg: number | null;
  observation_count: number;
  confidence: "insufficient" | "preliminary" | "robust";
  change_pct: number | null;
  slope_per_observation: number | null;
  points: ProgressPoint[];
};

export type ExerciseProgressResponse = {
  exercise_id: number;
  observation_type: "training" | "benchmark";
  trends: ExerciseTrend[];
};

export async function getMovementGroupProgress() {
  return api<MovementGroupProgress[]>("/progress/movement-groups");
}

export async function getExerciseProgress(
  exerciseId: number,
  observationType: "training" | "benchmark" = "training",
) {
  return api<ExerciseProgressResponse>(
    `/progress/exercises/${exerciseId}?observation_type=${observationType}`,
  );
}