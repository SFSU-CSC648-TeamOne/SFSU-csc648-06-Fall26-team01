/// <reference types="jest" />
import type { RecordDetail, RecordEntry } from "../lib/records";
import {
  buildVolumeSeries,
  MAX_VOLUME_POINTS,
  volumeChange,
  type VolumePoint,
} from "../lib/volumeSeries";

let nextEntryId = 1;

function entry(overrides: Partial<RecordEntry> = {}): RecordEntry {
  return {
    id: nextEntryId++,
    exercise_id: 1,
    exercise_name: "Squat",
    set_number: 1,
    reps: null,
    weight_kg: null,
    duration_seconds: null,
    distance_m: null,
    status: "completed",
    substituted_for_exercise_id: null,
    prescription_set_id: null,
    observation_type: "training",
    load_basis: null,
    assistance_kg: null,
    is_user_modified: false,
    ...overrides,
  };
}

// Midday UTC so the calendar date is the same in every US/EU time zone.
function record(
  id: number,
  performedAt: string,
  entries: RecordEntry[] = []
): RecordDetail {
  return {
    id,
    workout_session_id: null,
    session_name: null,
    performed_at: performedAt,
    available_minutes: null,
    duration_minutes: null,
    entry_count: entries.length,
    program_slug: null,
    program_week: null,
    program_day: null,
    notes: null,
    entries,
  };
}

const point = (value: number, id = value): VolumePoint => ({
  id,
  performedAt: "2026-12-07T12:00:00Z",
  label: "Dec 7",
  value,
});

describe("buildVolumeSeries", () => {
  test("sums completed reps × kg: 10×20 + 8×25 = 400", () => {
    const [p] = buildVolumeSeries([
      record(1, "2026-12-07T12:00:00Z", [
        entry({ reps: 10, weight_kg: 20 }),
        entry({ reps: 8, weight_kg: 25 }),
      ]),
    ]);

    expect(p.value).toBe(400);
  });

  test("excludes a skipped 10×100 set", () => {
    const [p] = buildVolumeSeries([
      record(1, "2026-12-07T12:00:00Z", [
        entry({ reps: 10, weight_kg: 20 }),
        entry({ reps: 8, weight_kg: 25 }),
        entry({ reps: 10, weight_kg: 100, status: "skipped" }),
      ]),
    ]);

    expect(p.value).toBe(400);
  });

  test("null weight, null reps and duration-only entries give 0, not NaN", () => {
    const points = buildVolumeSeries([
      record(1, "2026-12-01T12:00:00Z", [entry({ reps: 12, weight_kg: null })]),
      record(2, "2026-12-02T12:00:00Z", [entry({ reps: null, weight_kg: 40 })]),
      record(3, "2026-12-03T12:00:00Z", [entry({ duration_seconds: 60 })]),
    ]);

    expect(points.map((p) => p.value)).toEqual([0, 0, 0]);
    expect(points.some((p) => Number.isNaN(p.value))).toBe(false);
  });

  test("sorts unsorted input oldest first without mutating it", () => {
    const input = [
      record(3, "2026-12-07T12:00:00Z"),
      record(1, "2026-12-01T12:00:00Z"),
      record(2, "2026-12-04T12:00:00Z"),
    ];

    const points = buildVolumeSeries(input);

    expect(points.map((p) => p.id)).toEqual([1, 2, 3]);
    expect(input.map((r) => r.id)).toEqual([3, 1, 2]);
  });

  test("two workouts on the same date stay two points, ordered by time then id", () => {
    const points = buildVolumeSeries([
      record(8, "2026-12-07T18:00:00Z"),
      record(5, "2026-12-07T12:00:00Z"),
      record(4, "2026-12-07T12:00:00Z"),
    ]);

    expect(points.map((p) => p.id)).toEqual([4, 5, 8]);
  });

  test("keeps only the latest 10 workouts when there are more", () => {
    const input = Array.from({ length: 12 }, (_, i) =>
      record(i + 1, `2026-11-${String(i + 10).padStart(2, "0")}T12:00:00Z`)
    );

    const points = buildVolumeSeries(input);

    expect(MAX_VOLUME_POINTS).toBe(10);
    expect(points).toHaveLength(10);
    expect(points.map((p) => p.id)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  test("labels are a short readable date with no year or trailing comma", () => {
    const iso = "2026-12-07T12:00:00Z";
    const [p] = buildVolumeSeries([record(1, iso)]);

    expect(p.label).toBe(
      new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" })
    );
    expect(p.label).not.toMatch(/2026|,$/);
    expect(p.performedAt).toBe(iso);
  });

  test("empty input gives []", () => {
    expect(buildVolumeSeries([])).toEqual([]);
  });
});

describe("volumeChange", () => {
  test("same rule as before: rounded percent from first to last", () => {
    expect(volumeChange([point(400), point(500), point(600)])).toBe(50);
    expect(volumeChange([point(300, 1), point(200, 2)])).toBe(-33);
  });

  test("returns null when the first value is 0", () => {
    expect(volumeChange([point(0, 1), point(400, 2)])).toBeNull();
  });

  test("returns null for no points", () => {
    expect(volumeChange([])).toBeNull();
  });
});
