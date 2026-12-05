import { renderHook, waitFor } from "@testing-library/react";
import { api } from "../lib/auth";
import { buildSchedule, CATALOG_IDS, getProgram } from "../app/programs/programsData";
import { useProgramPrescription } from "../app/programs/useProgramPrescription";

jest.mock("../lib/auth", () => ({ api: jest.fn() }));

test("loads the saved prescription and preserves a zero-baseline regression", async () => {
  const program = getProgram("bw")!;
  const days = buildSchedule(program);
  const prescription = {
    id: 17, program_instance_id: 3, program_slug: "bw",
    program_week: 1, program_day: 1, status: "planned",
    sets: [{
      id: 42, exercise_id: CATALOG_IDS["incline-push-up"], set_number: 1,
      target_reps: 1, target_duration_seconds: null, target_weight_kg: null,
      load_basis: "bodyweight", is_optional: false,
    }],
  };
  (api as jest.Mock).mockImplementation((path: string) => {
    if (path.startsWith("/program-baselines/latest")) {
      return Promise.resolve({
        id: 1, program_slug: "bw", attempt_id: "a", created_at: "2026-01-01",
        results: [{ exercise_id: "incline-push-up", value: 0, load_kg: null }],
      });
    }
    if (path.startsWith("/adaptations/planned-schedule")) return Promise.resolve([prescription]);
    if (path.startsWith("/workout-records/program-completion")) return Promise.resolve([]);
    throw new Error(`Unexpected request: ${path}`);
  });

  const { result } = renderHook(() => useProgramPrescription(program, days, 1, false));
  await waitFor(() => expect(result.current.loading).toBe(false));

  expect(result.current.days[0].prescription).toEqual(prescription);
  const pushUp = result.current.days[0].exercises.find((item) => item.exercise.id === "incline-push-up")!;
  expect(pushUp.reps).toBe(0);
  expect(pushUp.plannedSets?.[0].id).toBe(42);
});
