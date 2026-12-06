import { applyPlannedTargets, findPlannedSets } from "../app/programs/prescription";
import { buildSchedule, CATALOG_IDS, getProgram } from "../app/programs/programsData";
import type { PlannedDay } from "../app/programs/prescription";

const program = getProgram("bw")!;
const days = buildSchedule(program);

function plan(overrides: Partial<Record<number, number[]>> = {}): PlannedDay[] {
  // Week 1, workout day 1 of the BW program: push-up, pike push-up, bench dip, plank, mountain climbers.
  const sets = Object.entries(overrides).flatMap(([exerciseId, reps]) =>
    reps!.map((target, index) => ({
      id: Number(exerciseId) * 10 + index,
      exercise_id: Number(exerciseId),
      set_number: index + 1,
      target_reps: target,
      target_duration_seconds: null,
      target_weight_kg: null,
      load_basis: "bodyweight",
      is_optional: false,
      logged: false,
    })),
  );

  return [
    {
      id: 1,
      program_instance_id: 1,
      program_slug: "bw",
      program_week: 1,
      program_day: 1,
      status: "planned",
      sets,
    },
  ];
}

describe("findPlannedSets", () => {
  test("returns the sets of one exercise on one day in set order", () => {
    const schedule = plan({ [CATALOG_IDS["incline-push-up"]]: [6, 7, 8] });
    schedule[0].sets.reverse();

    const found = findPlannedSets(schedule, 1, 1, CATALOG_IDS["incline-push-up"]);

    expect(found.map((item) => item.set_number)).toEqual([1, 2, 3]);
  });

  test("returns nothing for another day or exercise", () => {
    const schedule = plan({ [CATALOG_IDS["incline-push-up"]]: [6] });

    expect(findPlannedSets(schedule, 1, 2, CATALOG_IDS["incline-push-up"])).toEqual([]);
    expect(findPlannedSets(schedule, 1, 1, CATALOG_IDS["plank"])).toEqual([]);
  });
});

describe("applyPlannedTargets", () => {
  test("returns the calculated days when there is no stored plan", () => {
    expect(applyPlannedTargets(days, [])).toBe(days);
  });

  test("shows the stored number of sets and the first set's target", () => {
    const result = applyPlannedTargets(days, plan({ [CATALOG_IDS["incline-push-up"]]: [6, 7] }));

    const pushUp = result[0].exercises.find((e) => e.exercise.id === "incline-push-up")!;

    expect(pushUp.sets).toBe(2);
    expect(pushUp.reps).toBe(6);
  });

  test("keeps the calculated values for exercises without a stored plan", () => {
    const result = applyPlannedTargets(days, plan({ [CATALOG_IDS["incline-push-up"]]: [6] }));

    const pike = result[0].exercises.find((e) => e.exercise.id === "pike-push-up")!;
    const original = days[0].exercises.find((e) => e.exercise.id === "pike-push-up")!;

    expect(pike).toEqual(original);
  });

  test("keeps a regression target of 0 instead of the stored minimum", () => {
    const needsRegression = days.map((day) => ({
      ...day,
      exercises: day.exercises.map((e) => ({ ...e, reps: 0 })),
    }));

    const result = applyPlannedTargets(
      needsRegression,
      plan({ [CATALOG_IDS["incline-push-up"]]: [1] }),
    );

    expect(result[0].exercises.every((e) => e.reps === 0)).toBe(true);
  });

  test("leaves rest days alone", () => {
    const result = applyPlannedTargets(days, plan({ [CATALOG_IDS["incline-push-up"]]: [6] }));
    const rest = result.filter((day) => day.rest);

    expect(rest.length).toBeGreaterThan(0);
    expect(rest.every((day) => day.exercises.length === 0)).toBe(true);
  });
});
