"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import Navbar from "../../../../../components/Navbar";
import { api, useAuth } from "../../../../../lib/auth";
import {
  readProgress,
  writeLast,
  writeProgress,
} from "../../../../../lib/programProgress";
import {
  buildSchedule,
  CATALOG_IDS,
  DUMMY_MODELS,
  getProgram,
} from "../../../programsData";
import s from "./exercise.module.css";
import { useProgramPrescription } from "../../../useProgramPrescription";
import { findPlannedSets, type PlannedDay } from "../../../prescription";

const ScanViewer = dynamic(
  () => import("../../../../../components/ScanViewer"),
  {
    ssr: false,
    loading: () => <div className={s.empty}>Loading 3D scan...</div>,
  },
);

const DummyViewer = dynamic(
  () => import("../../../../../components/DummyViewer"),
  {
    ssr: false,
    loading: () => <div className={s.empty}>Loading 3D demo...</div>,
  },
);

type Found = { id: number; name: string };

// Stable empty list, so the hook's default does not change on every render.
const NO_SCHEDULE: PlannedDay[] = [];

type Scan = {
  position: number;
  label: string;
  description?: string | null;
  model_url?: string | null;
};

type Model = { video_url?: string | null };

// adding a type and helper
type Detail = {
  description?: string | null;
  primary_muscles?: string[];
  secondary_muscles?: string[];
  equipment?: string[];
  license_name?: string | null;
  license_author?: string | null;
};

// hides text
const usable = (t?: string | null) => {
  const x = (t ?? "").trim();
  return x.length >= 20 && !x.startsWith("Custom description created by");
};

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "");

const clock = (ms: number) => {
  const sec = Math.floor(ms / 1000);
  return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
};

/** One exercise of a program day: video on top, two Niantic scans below, big timer + rep counter on the right. */
export default function ExerciseWorkout({
  slug,
  exKey,
}: {
  slug: string;
  exKey: string;
}) {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const uid = user?.id ?? "guest";
  const program = getProgram(slug)!;

  const templateDays = useMemo(() => buildSchedule(program), [program]);

  const {
    days,
    baseline,
    schedule = NO_SCHEDULE,
    loading: baselineLoading,
    error: baselineError,
  } = useProgramPrescription(
    program,
    templateDays,
    user?.id ?? null,
    authLoading,
  );

  const day = days.find((d) => d.exercises.some((e) => e.key === exKey));

  // Same order as the program page: core exercises first, then optional ones.
  const list = useMemo(
    () =>
      day
        ? [
            ...day.exercises.filter((e) => e.role === "core"),
            ...day.exercises.filter((e) => e.role === "accessory"),
          ]
        : [],
    [day],
  );

  const index = list.findIndex((e) => e.key === exKey);
  const item = list[index];
  const dummy = item ? DUMMY_MODELS[item.exercise.id] : undefined;

  // ---- media from the backend (matched by exact exercise name) ----
  const [video, setVideo] = useState<string | null>(null);
  const [scans, setScans] = useState<Scan[]>([]);

  // Numeric exercise ID returned by our backend (WGER catalog ID).
  const [catalogExerciseId, setCatalogExerciseId] = useState<number | null>(
    null,
  );

  // Keep track of completed sets instead of losing reps when moving to the next set.
  type RecordedSet = {
    set_number: number;
    reps: number | null;
    duration_seconds: number | null;
    weight_kg: number | null;
    status: "completed" | "skipped";
    // From the stored plan; the adaptive engine reads these.
    load_basis?: string;
    prescription_set_id?: number;
  };

  const [completedSets, setCompletedSets] = useState<RecordedSet[]>([]);

  // Track saving so users can't accidentally submit twice.
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const [mediaLoading, setMediaLoading] = useState(true);

  // Video and scans are looked up by this database name (the `demo` field in programsData.ts, else the exercise name).
  const name = item ? (item.exercise.demo ?? item.exercise.name) : undefined;

  // Video file in public/ (the `video` field in programsData.ts), used when the database has no video for `name`.
  const fallbackVideo = item?.exercise.video ?? null;

  // Database id of the exercise, matched by hand in CATALOG_IDS (programsData.ts).
  // Used for logging, details and media, because database names rarely equal our program names exactly.
  const catalogId = item ? CATALOG_IDS[item.exercise.id] : undefined;

  // Exercises with a `demo` name keep the old lookup by that database name.
  const mediaId = item?.exercise.demo ? undefined : catalogId;

  useEffect(() => {
    if (!name) return;

    let live = true;

    // This component is reused when moving to the next exercise, so clear the previous one's media first.
    setVideo(fallbackVideo);
    setScans([]);
    setMediaLoading(true);

    (async () => {
      try {
        let id = mediaId;

        if (id === undefined) {
          const page = await api<{ items: Found[] }>(
            `/exercises?q=${encodeURIComponent(name)}&limit=50`,
          );

          const hit = page.items.find((x) => norm(x.name) === norm(name));
          if (!hit) return;

          id = hit.id;
        }

        const [m, sc] = await Promise.all([
          api<Model>(`/exercises/${id}/model`).catch(() => ({}) as Model),
          api<Scan[]>(`/exercises/${id}/scans`).catch(() => [] as Scan[]),
        ]);

        if (live) {
          setVideo(m.video_url ?? fallbackVideo);
          setScans([...sc].sort((a, b) => a.position - b.position));
        }
      } catch {
      } finally {
        if (live) setMediaLoading(false);
      }
    })();

    return () => {
      live = false;
    };
  }, [name, fallbackVideo, mediaId]);

  // Numeric ID of this exercise in the backend: use the hand-matched CATALOG_IDS entry,
  // and only search by exact name when there is none.
  useEffect(() => {
    if (!item) return;

    if (catalogId !== undefined) {
      setCatalogExerciseId(catalogId);
      return;
    }

    let live = true;
    setCatalogExerciseId(null);

    api<{ items: Found[] }>(
      `/exercises?q=${encodeURIComponent(item.exercise.name)}&limit=50`,
    )
      .then((page) => {
        const match = page.items.find(
          (exercise) => norm(exercise.name) === norm(item.exercise.name),
        );

        if (live) {
          setCatalogExerciseId(match?.id ?? null);
        }
      })
      .catch(() => {
        if (live) setCatalogExerciseId(null);
      });

    return () => {
      live = false;
    };
  }, [item, catalogId]);

  // Exercise info from our own API (description, muscles, equipment, license; originally imported from WGER)
  const [detail, setDetail] = useState<Detail | null>(null);

  useEffect(() => {
    setDetail(null);
    if (!catalogId) return;

    let live = true;

    api<Detail>(`/exercises/${catalogId}`)
      .then((d) => {
        if (live) setDetail(d);
      })
      .catch(() => {});

    return () => {
      live = false;
    };
  }, [catalogId]);

  // ---- big timer (stopwatch) ----
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const startedAt = useRef(0);

  useEffect(() => {
    if (!running) return;

    startedAt.current = Date.now() - elapsed;

    const id = setInterval(
      () => setElapsed(Date.now() - startedAt.current),
      200,
    );

    return () => clearInterval(id);

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  // ---- rep counter ----
  const [set, setSet] = useState(1);
  const [reps, setReps] = useState(0);
  const [weight, setWeight] = useState("");

  const targetSets = item?.sets ?? 3;
  const baseReps = item?.reps ?? 10;

  // Sets the adaptive engine prescribed for this exercise today.
  // Empty without a stored plan (guest, or the plan could not be built).
  const plannedExerciseId = catalogId ?? catalogExerciseId;

  const plannedSets = useMemo(
    () =>
      day && plannedExerciseId != null
        ? findPlannedSets(schedule, day.week, day.day, plannedExerciseId)
        : [],
    [schedule, day, plannedExerciseId],
  );

  const plannedSet = plannedSets.find((p) => p.set_number === set);

  const targetReps = plannedSet
    ? (plannedSet.target_reps ?? plannedSet.target_duration_seconds ?? baseReps)
    : baseReps;

  const isTimed =
    item?.exercise.id === "plank" || item?.exercise.id === "wall-sit";

  const needsRegression = baseReps <= 0;

  // Weight is only entered for sets prescribed with an external or added load.
  const weighted =
    plannedSet?.load_basis === "external" || plannedSet?.load_basis === "added";

  const weightValue =
    weight !== ""
      ? weight
      : plannedSet?.target_weight_kg != null
        ? String(plannedSet.target_weight_kg)
        : "";

  const weightNumber = Number(weightValue);

  const weightKg =
    weighted &&
    weightValue !== "" &&
    Number.isFinite(weightNumber) &&
    weightNumber >= 0
      ? weightNumber
      : null;

  // ---- reset state when moving to a new exercise ----
  useEffect(() => {
    setSet(1);
    setReps(0);
    setWeight("");
    setRunning(false);
    setElapsed(0);
    setCompletedSets([]);
    setSaveError("");
    setSaving(false);
  }, [exKey]);

  const allDone = set > targetSets;

  const setComplete =
    !allDone &&
    !needsRegression &&
    (isTimed ? elapsed >= targetReps * 1000 : reps >= targetReps);

  const nextSet = () => {
    if (allDone) return;

    const actualSeconds = Math.floor(elapsed / 1000);

    const hasPerformance = isTimed ? actualSeconds > 0 : reps > 0;
    if (!hasPerformance) return;

    const result: RecordedSet = {
      set_number: set,
      reps: isTimed ? null : reps,
      duration_seconds: isTimed ? actualSeconds : null,
      weight_kg: weightKg,
      status: "completed",
      load_basis: plannedSet?.load_basis,
      prescription_set_id: plannedSet?.id,
    };

    setCompletedSets((current) => [...current, result]);
    setSet((current) => current + 1);
    setReps(0);
    setElapsed(0);
    setRunning(false);
  };

  const skipSet = () => {
    if (allDone) return;

    setCompletedSets((current) => [
      ...current,
      {
        set_number: set,
        reps: null,
        duration_seconds: null,
        weight_kg: null,
        status: "skipped",
        load_basis: plannedSet?.load_basis,
        prescription_set_id: plannedSet?.id,
      },
    ]);

    setSet((current) => current + 1);
    setReps(0);
    setElapsed(0);
    setRunning(false);
  };

  // ---- finish ----
  const finish = useCallback(async () => {
    if (!item || !day || needsRegression || saving) return;

    if (catalogExerciseId === null) {
      setSaveError("Could not find this exercise in the database.");
      return;
    }

    setSaving(true);
    setSaveError("");

    const setsToSave = [...completedSets];

    // Include the current set if it is complete but has not been recorded yet.
    if (setComplete && !allDone) {
      setsToSave.push({
        set_number: set,
        reps: isTimed ? null : reps,
        duration_seconds: isTimed ? Math.floor(elapsed / 1000) : null,
        weight_kg: weightKg,
        status: "completed",
        load_basis: plannedSet?.load_basis,
        prescription_set_id: plannedSet?.id,
      });
    }

    if (setsToSave.length === 0) {
      setSaveError("Complete at least one set before finishing.");
      setSaving(false);
      return;
    }

    try {
      await api("/workout-records", {
        method: "POST",
        body: JSON.stringify({
          program_slug: slug,
          program_week: day.week,
          // Workout day inside the week (1-5), the same numbering the plan uses.
          program_day: day.day,
          entries: setsToSave.map((completedSet) => ({
            exercise_id: catalogExerciseId,
            set_number: completedSet.set_number,
            reps: completedSet.reps,
            duration_seconds: completedSet.duration_seconds,
            weight_kg: completedSet.weight_kg,
            status: completedSet.status,
            load_basis: completedSet.load_basis,
            prescription_set_id: completedSet.prescription_set_id,
          })),
        }),
      });

      // Update local progress only after the backend confirms the save.
      if (!authLoading) {
        const st = readProgress(uid, slug);

        writeProgress(uid, slug, {
          ...st,
          checked: { ...st.checked, [item.key]: true },
        });

        writeLast(uid, {
          slug,
          day: day.number,
          view: "daily",
          week: day.week,
        });
      }

      const next = list[index + 1];

      router.push(
        next ? `/programs/${slug}/exercise/${next.key}` : `/programs/${slug}`,
      );
    } catch (e) {
      setSaveError(
        e instanceof Error ? e.message : "Could not save your workout.",
      );
      setSaving(false);
    }
  }, [
    item,
    day,
    needsRegression,
    saving,
    catalogExerciseId,
    completedSets,
    setComplete,
    allDone,
    set,
    isTimed,
    elapsed,
    reps,
    weightKg,
    plannedSet,
    slug,
    authLoading,
    uid,
    list,
    index,
    router,
  ]);

  if (authLoading || baselineLoading) {
    return (
      <>
        <Navbar />
        <main className={s.page}>
          <p className={s.banner}>Loading your training prescription...</p>
        </main>
      </>
    );
  }

  if (baselineError) {
    return (
      <>
        <Navbar />
        <main className={s.page}>
          <p className={s.banner}>Error loading baseline.</p>
        </main>
      </>
    );
  }

  if (user && !baseline) {
    return (
      <>
        <Navbar />
        <main className={s.page}>
          <h1>Assessment required</h1>
          <p>Complete your program baseline before training.</p>
          <Link href={`/assessment/${slug}`} className={s.back}>
            Take assessment →
          </Link>
        </main>
      </>
    );
  }

  if (!item || !day) {
    return (
      <>
        <Navbar />
        <main className={s.page}>
          <p className={s.empty}>Exercise not found.</p>
          <Link href={`/programs/${slug}`} className={s.back}>
            ← Back to program
          </Link>
        </main>
      </>
    );
  }

  const prev = list[index - 1];
  const next = list[index + 1];

  return (
    <>
      <Navbar />

      <main className={s.page}>
        <Link href={`/programs/${slug}`} className={s.back}>
          ← {program.name} · Day {day.number}
        </Link>

        <header className={s.head}>
          <p className={s.kicker}>
            Week {day.week} · Day {day.number} · Exercise {index + 1} of{" "}
            {list.length}
            {item.role === "accessory" ? " · optional" : ""}
          </p>

          <h1 className={s.h1}>{item.exercise.name}</h1>

          <p className={s.meta}>
            {" "}
            {needsRegression
              ? "Exercise regression required"
              : `${item.sets} sets × ${item.reps} ${
                  isTimed ? "seconds" : "reps"
                }`}
            {" · "} {item.exercise.muscle}
            {" · "} {item.exercise.equipment}
          </p>
        </header>

        <div className={s.layout}>
          {/* LEFT: video on top, details, Niantic scans below */}
          <div className={s.media}>
            <section className={s.card} aria-label="Exercise video">
              <div className={s.cardTop}>
                <span>3D VIDEO</span>
                <span>
                  {video
                    ? "PLAYING IN GYM SCAN"
                    : dummy
                      ? "3D DEMO · DRAG TO ROTATE"
                      : mediaLoading
                        ? "LOADING"
                        : "NOT UPLOADED YET"}
                </span>
              </div>

              {video ? (
                <video
                  className={s.video}
                  src={video}
                  controls
                  playsInline
                  loop
                  preload="metadata"
                />
              ) : dummy ? (
                <DummyViewer url={dummy.url} clip={dummy.clip} />
              ) : (
                <div className={s.videoEmpty}>
                  {mediaLoading
                    ? "Loading video..."
                    : "The demonstration video for this exercise is not uploaded yet."}
                </div>
              )}

              {dummy && !video && (
                <div className={s.cap}>
                  <small>3D motion by KinemIQ</small>
                </div>
              )}
            </section>

            {detail && (
              <section className={s.card} aria-label="Exercise details">
                <div className={s.cardTop}>
                  <span>HOW TO</span>
                  <span>FROM WGER</span>
                </div>

                <div className={s.cap}>
                  {usable(detail.description) && (
                    <small>{detail.description}</small>
                  )}

                  {!!detail.primary_muscles?.length && (
                    <small>
                      <b>Primary:</b> {detail.primary_muscles.join(", ")}
                    </small>
                  )}

                  {!!detail.secondary_muscles?.length && (
                    <small>
                      <b>Secondary:</b>{" "}
                      {detail.secondary_muscles.join(", ")}
                    </small>
                  )}

                  {!!detail.equipment?.length && (
                    <small>
                      <b>Equipment:</b> {detail.equipment.join(", ")}
                    </small>
                  )}

                  <small>
                    Source: wger.de · {detail.license_name ?? "CC-BY-SA"} ·{" "}
                    {detail.license_author ?? "wger.de contributors"}
                  </small>
                </div>
              </section>
            )}

            <section aria-label="Niantic 3D posture scans">
              <h2 className={s.h2}>Niantic 3D posture scans</h2>

              <div className={s.scanGrid}>
                {[0, 1].map((i) => {
                  const sc = scans[i];

                  return (
                    <div className={s.card} key={i}>
                      <div className={s.cardTop}>
                        <span>NIANTIC 3D SCAN</span>
                        <span>DRAG TO ROTATE</span>
                      </div>

                      {sc?.model_url ? (
                        <ScanViewer url={sc.model_url} />
                      ) : (
                        <div className={s.scanEmpty}>
                          {mediaLoading
                            ? "Loading scan..."
                            : `Posture scan ${i + 1} is not uploaded yet.`}
                        </div>
                      )}

                      <div className={s.cap}>
                        <b>
                          {i + 1}{" "}
                          {sc?.label ??
                            (i === 0 ? "Top position" : "Bottom position")}
                        </b>
                        {sc?.description && <small>{sc.description}</small>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* RIGHT: big timer + rep counter */}
          <aside className={s.side} aria-label="Timer and rep counter">
            <section className={s.panel}>
              <p className={s.label}>Timer</p>

              <p className={s.clock} role="timer" aria-live="off">
                {clock(elapsed)}
              </p>

              <div className={s.row}>
                <button
                  type="button"
                  className={running ? s.btnPause : s.btnStart}
                  onClick={() => setRunning((r) => !r)}
                >
                  {running ? "Pause" : elapsed > 0 ? "Resume" : "Start"}
                </button>

                <button
                  type="button"
                  className={s.btnGhost}
                  onClick={() => {
                    setRunning(false);
                    setElapsed(0);
                  }}
                >
                  Reset
                </button>
              </div>
            </section>

            <section className={s.panel}>
              <div className={s.setsRow}>
                <p className={s.label}>
                  {allDone ? "All sets done" : `Set ${set} of ${targetSets}`}
                </p>

                <span className={s.dots} aria-hidden="true">
                  {Array.from({ length: targetSets }, (_, i) => (
                    <i
                      key={i}
                      className={
                        i < set - 1 || allDone
                          ? s.dotOn
                          : i === set - 1
                            ? s.dotNow
                            : ""
                      }
                    />
                  ))}
                </span>
              </div>

              <p className={s.reps} role="status" aria-live="polite">
                {" "}
                {isTimed
                  ? Math.floor(elapsed / 1000)
                  : allDone
                    ? targetReps
                    : reps}
                <small>
                  {" / "} {targetReps} {isTimed ? "sec" : "reps"}
                </small>
              </p>

              {!isTimed && (
                <div>
                  <label htmlFor="actual-reps">
                    Actual repetitions completed
                  </label>

                  <input
                    id="actual-reps"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={1000}
                    step={1}
                    value={reps}
                    disabled={allDone}
                    onChange={(e) => {
                      const value = e.target.value;

                      if (value === "") {
                        setReps(0);
                        return;
                      }

                      const number = Number(value);

                      if (
                        Number.isInteger(number) &&
                        number >= 0 &&
                        number <= 1000
                      ) {
                        setReps(number);
                      }
                    }}
                    className={s.repInput}
                  />

                  <small>Target: {targetReps} reps</small>
                </div>
              )}

              {weighted && (
                <div>
                  <label htmlFor="actual-weight">Weight used (kg)</label>

                  <input
                    id="actual-weight"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={2000}
                    step={0.5}
                    value={weightValue}
                    disabled={allDone}
                    onChange={(e) => setWeight(e.target.value)}
                    className={s.repInput}
                  />

                  <small>Target: {plannedSet?.target_weight_kg} kg</small>
                </div>
              )}

              <button
                type="button"
                className={s.btnStart}
                onClick={() => {
                  if (needsRegression || allDone) return;

                  if (isTimed) {
                    setRunning((r) => !r);
                    return;
                  }

                  if (reps < targetReps) {
                    setReps((current) => Math.min(current + 1, targetReps));
                  }
                }}
                disabled={
                  needsRegression ||
                  allDone ||
                  (isTimed ? elapsed >= targetReps * 1000 : reps >= targetReps)
                }
              >
                {needsRegression
                  ? "REGRESSION NEEDED"
                  : allDone
                    ? "DONE"
                    : setComplete
                      ? "SET COMPLETE"
                      : isTimed
                        ? "USE TIMER"
                        : "+1 REP"}
              </button>

              {!allDone && (
                <div className={s.row}>
                    <button
                      type="button"
                      onClick={nextSet}
                      disabled={isTimed ? elapsed < 1000 : reps === 0}
                    >
                      Save set
                    </button>

                    <button
                      type="button"
                      onClick={skipSet}
                    >
                      Skip set
                    </button>
                </div>
              )}

              <button
                  type="button"
                  className={s.btnGhost}
                  onClick={() => {
                    setSet(1);
                    setReps(0);
                    setRunning(false);
                    setElapsed(0);
                    setCompletedSets([]);
                  }}
                >
                  Reset reps
              </button>
            </section>

            {saveError && (
              <p className={s.banner} role="alert">
                {saveError}
              </p>
            )}

            <button
              type="button"
              className={s.finish}
              onClick={finish}
              disabled={needsRegression || saving}
            >
              {saving
                ? "Saving..."
                : needsRegression
                  ? "Prescription needs review"
                  : next
                    ? "Mark done · next exercise →"
                    : "Mark done · finish day ✓"}
            </button>

            <div className={s.nav}>
              {prev ? (
                <Link href={`/programs/${slug}/exercise/${prev.key}`}>
                  ← {prev.exercise.name}
                </Link>
              ) : (
                <span />
              )}

              {next && (
                <Link href={`/programs/${slug}/exercise/${next.key}`}>
                  {next.exercise.name} →
                </Link>
              )}
            </div>
          </aside>
        </div>
      </main>
    </>
  );
}
