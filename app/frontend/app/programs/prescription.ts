import { CATALOG_IDS, type Program, type ScheduledDay } from "./programsData";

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

// Related movements share a small adjustment.
// This is NOT an assertion that their strength is identical.
// Hard coded here for now, but could be moved to the backend in the future.
const MOVEMENT_GROUPS: Record<string, Record<string, string[]>> = {
  bw: {
    "incline-push-up": [
      "incline-push-up",
      "pike-push-up",
      "bench-dip",
    ],
    "bodyweight-squat": [
      "bodyweight-squat",
      "bulgarian-split-squat",
      "glute-bridge",
      "burpee",
    ],
    plank: ["plank"],
  },
  ldw: {
    "dumbbell-bench-press": [
      "dumbbell-bench-press",
      "dumbbell-lateral-raise",
      "cable-fly",
      "triceps-pushdown",
    ],
    "box-squat": [
      "box-squat",
      "bulgarian-split-squat",
    ],
    "romanian-deadlift": [
      "romanian-deadlift",
      "pull-up",
      "banded-scapular-retraction",
      "dumbbell-curl",
    ],
  },
};

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

function findAnchor(program: Program, exerciseId: string) {
  const groups = MOVEMENT_GROUPS[program.slug] ?? {};

  return Object.keys(groups).find((anchor) =>
    groups[anchor].includes(exerciseId),
  );
}

export function personalizeSchedule(
  program: Program,
  days: ScheduledDay[],
  baseline: ProgramBaseline | null,
): ScheduledDay[] {
  if (!baseline || baseline.program_slug !== program.slug) {
    return days;
  }

  const measurements = new Map(baseline.results.map((r) => [r.exercise_id, r]));

  const firstWeek = program.weekSchemes[0];
  const maxReps = program.slug === "bw" ? 20 : 15;

  return days.map((day) => {
    if (day.rest) return day;

    return {
      ...day,
      exercises: day.exercises.map((item) => {
        const anchor = findAnchor(program, item.exercise.id);
        const test = anchor ? measurements.get(anchor) : undefined;

        if (!test) return item;

        // Plank is recorded in seconds, not repetitions.
        if (item.exercise.id === "plank") {
          const targetSeconds =
            test.value === 0 ? 0 : clamp(Math.floor(test.value * 0.5), 5, 120);

          return {
            ...item,
            sets: 2,
            reps: targetSeconds,
          };
        }

        // Use a portion of the measured repetitions as a
        // starting training target.
        const startingReps =
          test.value === 0
            ? 0
            : clamp(Math.floor(test.value * 0.5), 1, maxReps);

        const sets = test.value < 6 ? 2 : item.sets;

        if (item.exercise.id === anchor) {
          const weekRatio = item.reps / firstWeek.reps;

          return {
            ...item,
            sets,
            reps:
              startingReps === 0
                ? 0
                : clamp(Math.round(startingReps * weekRatio), 1, maxReps),
          };
        }

        // Related exercises receive a limited adjustment.
        // We do not equate a bench press score to a cable fly
        // repetition maximum, for example.
        const ratio =
          startingReps === 0
            ? 0.75
            : clamp(startingReps / firstWeek.reps, 0.75, 1.25);

        return {
          ...item,
          sets,
          reps: clamp(Math.round(item.reps * ratio), 1, maxReps),
        };
      }),
    };
  });
}

// ---------------------------------------------------------------------------
// Planned prescriptions from the adaptive engine (GET /adaptations/planned-schedule)
// ---------------------------------------------------------------------------

export type PlannedSet = {
  id: number;
  exercise_id: number;
  set_number: number;
  target_reps: number | null;
  target_duration_seconds: number | null;
  target_weight_kg: number | null;
  load_basis: string;
  is_optional: boolean;
  logged: boolean; // added to fix green checkmark issue
};

export type PlannedDay = {
  id: number;
  program_instance_id: number;
  program_slug: string;
  program_week: number;
  program_day: number; // workout day inside the week (1-5)
  status: "planned" | "completed" | "skipped";
  sets: PlannedSet[];
};

// added to fix green checkmark issue
export function loggedExerciseKeys(
  day: ScheduledDay,
  schedule: PlannedDay[],
): Set<string> {
  const keys = new Set<string>();
  const planned = schedule.find(
    (entry) =>
      entry.program_week === day.week && entry.program_day === day.day,
  );

  if (!planned) return keys;

  for (const item of day.exercises) {
    const catalogId = CATALOG_IDS[item.exercise.id];

    if (catalogId === undefined) continue;

    const sets = planned.sets.filter((set) => set.exercise_id === catalogId);

    if (sets.length > 0 && sets.every((set) => set.logged)) {
      keys.add(item.key);
    }
  }

  return keys;
}

/** Planned sets of one exercise on one workout day, in set order. */
export function findPlannedSets(
  schedule: PlannedDay[],
  week: number,
  day: number,
  exerciseId: number,
): PlannedSet[] {
  const planned = schedule.find(
    (entry) => entry.program_week === week && entry.program_day === day,
  );

  return (planned?.sets ?? [])
    .filter((item) => item.exercise_id === exerciseId)
    .sort((a, b) => a.set_number - b.set_number);
}

/** A schedule day with saved targets attached where available*/
export type DayWithPrescription = Omit<ScheduledDay, "exercises"> & {prescription?: PlannedDay;
  exercises: (ScheduledDay["exercises"][number] & {
    plannedSets?: PlannedSet[];
  })[];
};

export function applyPlannedTargets(
  days: ScheduledDay[],
  schedule: PlannedDay[],
): DayWithPrescription[] {
  if (schedule.length === 0) return days;

  return days.map((day) => {
    if (day.rest) return day;

    const prescription = schedule.find(
      (entry) => entry.program_week === day.week && entry.program_day === day.day,
    );
    if (!prescription) return day;

    return {
      ...day,
      prescription,
      exercises: day.exercises.map((item) => {
        const catalogId = CATALOG_IDS[item.exercise.id];

        if (catalogId === undefined) return item;

        const plannedSets = findPlannedSets([prescription], day.week, day.day, catalogId);
        const first = plannedSets[0];
        if (!first) return item;
        if (item.reps <= 0) return {...item, plannedSets };

        return {
          ...item,
          plannedSets,
          sets: plannedSets.length,
          reps: first.target_reps ?? first.target_duration_seconds ?? item.reps,
        };
      }),
    };
  });
}
