
import type { RecordDetail } from "./records";

export type ProgressPoint = {
  date: string;
  value: number;
  changePercent: number | null;
};

export type ExerciseProgress = {
  exerciseId: number;
  exerciseName: string;
  metric: "volume" | "reps";
  points: ProgressPoint[];
};

export function buildExerciseProgress(
  records: RecordDetail[],
): ExerciseProgress[] {
  const exercises = new Map<
    number,
    {
      name: string;
      workouts: Map<string, { volume: number; reps: number; hasWeight: boolean }>;
    }
  >();

  for (const record of records) {
    for (const entry of record.entries) {
      if (entry.status !== "completed") continue;

      let exercise = exercises.get(entry.exercise_id);

      if (!exercise) {
        exercise = { name: entry.exercise_name, workouts: new Map() };
        exercises.set(entry.exercise_id, exercise);
      }

      const date = record.performed_at;
      let workout = exercise.workouts.get(date);

      if (!workout) {
        workout = { volume: 0, reps: 0, hasWeight: false };
        exercise.workouts.set(date, workout);
      }

      if (entry.weight_kg !== null && entry.reps !== null) {
        workout.volume += entry.weight_kg * entry.reps;
        workout.hasWeight = true;
      }

      workout.reps += entry.reps ?? 0;
    }
  }

  return Array.from(exercises.entries()).map(([exerciseId, exercise]) => {
    const workouts = Array.from(exercise.workouts.entries()).sort(
      ([a], [b]) => new Date(a).getTime() - new Date(b).getTime(),
    );

    const metric = workouts.some(([, workout]) => workout.hasWeight)
      ? "volume"
      : "reps";

    let previous: number | null = null;

    const points: ProgressPoint[] = workouts.map(([date, workout]) => {
      const value = metric === "volume" ? workout.volume : workout.reps;

      const changePercent =
        previous === null || previous <= 0
          ? null
          : Number((((value - previous) / previous) * 100).toFixed(1));

      previous = value;

      return { date, value, changePercent };
    });

    return {
      exerciseId,
      exerciseName: exercise.name,
      metric,
      points,
    };
  });
}
