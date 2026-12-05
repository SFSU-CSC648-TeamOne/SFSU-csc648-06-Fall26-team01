"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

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

type PlannedPrescriptionLookup = {
  program_instance_id: number | null;
  program_slug: string;
};

type Scan = {
  position: number;
  label: string;
  description?: string | null;
  model_url?: string | null;
};

type Model = { video_url?: string | null };

type Detail = {
  description?: string | null;
  primary_muscles?: string[];
  secondary_muscles?: string[];
  equipment?: string[];
  license_name?: string | null;
  license_author?: string | null;
};

const usable = (t?: string | null) => {
  const x = (t ?? "").trim();
  return x.length >= 20 && !x.startsWith("Custom description created by");
};

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "");

const clock = (ms: number) => {
  const sec = Math.floor(ms / 1000);
  return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
};

/** One exercise of a program day. */
export default function ExerciseWorkout({
  slug,
  exKey,
}: {
  slug: string;
  exKey: string;
}) {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const program = getProgram(slug)!;

  // Load the user's existing enrollment, then load its saved prescriptions.
  const templateDays = useMemo(() => buildSchedule(program), [program]);
  const [programInstanceId, setProgramInstanceId] = useState<number | null>(null);
  const [instanceLoading, setInstanceLoading] = useState(true);
  const [instanceError, setInstanceError] = useState("");

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      setProgramInstanceId(null);
      setInstanceLoading(false);
      setInstanceError("Please sign in to access your program prescription.");
      return;
    }

    let active = true;

    async function loadProgramInstance() {
      setInstanceLoading(true);
      setInstanceError("");

      try {
        const data = await api<PlannedPrescriptionLookup[]>(
          "/adaptations/planned-prescriptions",
        );

        const match = data.find(
          (entry) =>
            entry.program_slug === slug &&
            entry.program_instance_id !== null,
        );

        if (active) {
          setProgramInstanceId(match?.program_instance_id ?? null);

          if (!match) {
            setInstanceError(
              "No active enrollment was found for this program.",
            );
          }
        }
      } catch (error) {
        if (active) {
          setProgramInstanceId(null);
          setInstanceError(
            error instanceof Error
              ? error.message
              : "Unable to load your program enrollment.",
          );
        }
      } finally {
        if (active) setInstanceLoading(false);
      }
    }

    void loadProgramInstance();

    return () => {
      active = false;
    };
  }, [slug, user, authLoading]);

  const {
    prescriptions,
    loading: baselineLoading,
    error: baselineError,
    refresh,
  } = useProgramPrescription(
    programInstanceId,
    authLoading || instanceLoading,
  );

  const day = templateDays.find((d) =>
    d.exercises.some((e) => e.key === exKey),
  );

  const prescription = prescriptions.find(
    (entry) =>
      entry.program_week === day?.week &&
      entry.program_day === day?.day,
  );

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

  // ---- media from the backend ----
  const [video, setVideo] = useState<string | null>(null);
  const [scans, setScans] = useState<Scan[]>([]);

  type RecordedSet = {
    exercise_id: number;
    prescription_set_id: number;
    set_number: number;
    reps: number | null;
    duration_seconds: number | null;
    weight_kg: number | null;
    load_basis: string | null;
    status: "completed" | "skipped";
  };

  const [completedSets, setCompletedSets] = useState<RecordedSet[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [mediaLoading, setMediaLoading] = useState(true);

  const name = item
    ? item.exercise.demo ?? item.exercise.name
    : undefined;

  const fallbackVideo = item?.exercise.video ?? null;

  useEffect(() => {
    if (!name) return;

    let live = true;

    setVideo(fallbackVideo);
    setScans([]);
    setMediaLoading(true);

    (async () => {
      try {
        const page = await api<{ items: Found[] }>(
          `/exercises?q=${encodeURIComponent(name)}&limit=50`,
        );

        const hit = page.items.find((x) => norm(x.name) === norm(name));
        if (!hit) return;

        const [m, sc] = await Promise.all([
          api<Model>(`/exercises/${hit.id}/model`).catch(() => ({}) as Model),
          api<Scan[]>(`/exercises/${hit.id}/scans`).catch(() => [] as Scan[]),
        ]);

        if (live) {
          setVideo(m.video_url ?? fallbackVideo);
          setScans([...sc].sort((a, b) => a.position - b.position));
        }
      } catch {
        // Keep the local fallback video if the media lookup fails.
      } finally {
        if (live) setMediaLoading(false);
      }
    })();

    return () => {
      live = false;
    };
  }, [name, fallbackVideo]);

  // WGER exercise details.
  const catalogId = item ? CATALOG_IDS[item.exercise.id] : undefined;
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

  // ---- big timer ----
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
  const [actualWeight, setActualWeight] = useState("");

  // Match this exercise's prescription sets using its catalog exercise ID.
  const exercisePrescriptionSets = useMemo(
    () =>
      (prescription?.sets ?? [])
        .filter((plannedSet) => plannedSet.exercise_id === catalogId)
        .sort((a, b) => a.set_number - b.set_number),
    [prescription, catalogId],
  );

  const targetSets = exercisePrescriptionSets.length;
  const currentTarget = exercisePrescriptionSets[set - 1];

  const targetReps =
    currentTarget?.target_duration_seconds ??
    currentTarget?.target_reps ??
    0;

  const isTimed = currentTarget?.target_duration_seconds != null;
  const needsRegression = item?.reps === 0;
  const requiresWeight = currentTarget?.target_weight_kg != null;

  // Reset state when moving to a new exercise.
  useEffect(() => {
    setSet(1);
    setReps(0);
    setActualWeight("");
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

  function recordSet(status: RecordedSet["status"]): RecordedSet | null {
    if (!currentTarget || allDone || needsRegression) return null;

    const skipped = status === "skipped";
    const seconds = Math.floor(elapsed / 1000);
    const weight = !skipped && requiresWeight ? Number(actualWeight) : null;

    if (!skipped && (isTimed ? seconds <= 0 : reps <= 0)) return null;

    if (
      weight !== null &&
      (actualWeight.trim() === "" ||
        !Number.isFinite(weight) ||
        weight < 0 ||
        weight > 2000)
    ) {
      setSaveError("Enter the actual weight used, between 0 and 2000 kg.");
      return null;
    }

    return {
      exercise_id: currentTarget.exercise_id,
      prescription_set_id: currentTarget.id,
      set_number: currentTarget.set_number,
      reps: skipped || isTimed ? null : reps,
      duration_seconds: skipped || !isTimed ? null : seconds,
      weight_kg: weight,
      load_basis: currentTarget.load_basis ?? null,
      status,
    };
  }

  function advanceSet(status: RecordedSet["status"]) {
    const result = recordSet(status);
    if (!result) return;

    setCompletedSets((current) => [...current, result]);
    setSet((current) => current + 1);
    setReps(0);
    setElapsed(0);
    setRunning(false);
    setSaveError("");
  }

  const nextSet = () => advanceSet("completed");
  const skipSet = () => advanceSet("skipped");

  // ---- finish ----
  async function finish() {
    if (
      !item ||
      !day ||
      !prescription ||
      programInstanceId === null ||
      needsRegression ||
      saving
    ) {
      return;
    }

    setSaveError("");

    const setsToSave = [...completedSets];

    if (setComplete && !allDone) {
      const result = recordSet("completed");
      if (!result) return;
      setsToSave.push(result);
    }

    if (!setsToSave.some((entry) => entry.status === "completed")) {
      setSaveError("Complete at least one set before finishing.");
      return;
    }

    setSaving(true);

    try {
      await api("/workout-records", {
        method: "POST",
        body: JSON.stringify({
          program_slug: prescription.program_slug,
          program_week: prescription.program_week,
          program_day: prescription.program_day,
          entries: setsToSave,
        }),
      });

      // Save exercise and day progress locally after the backend confirms
      // the workout record was successfully saved.
      if (user) {
        const previousProgress = readProgress(user.id, slug);
        const isLastExerciseOfDay = index === list.length - 1;

        writeProgress(user.id, slug, {
          ...previousProgress,
          checked: {
            ...previousProgress.checked,
            [item.key]: true,
          },
          done: isLastExerciseOfDay
            ? {
                ...previousProgress.done,
                [day.number]: new Date().toISOString(),
              }
            : previousProgress.done,
        });

        writeLast(user.id, {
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
  }

  if (authLoading || instanceLoading || baselineLoading) {
    return (
      <>
        <Navbar />
        <main className={s.page}>
          <p className={s.banner}>Loading your training prescription...</p>
        </main>
      </>
    );
  }

  if (instanceError || baselineError) {
    return (
      <>
        <Navbar />
        <main className={s.page}>
          <p className={s.banner} role="alert">
            {instanceError || baselineError}
          </p>
          <button
            type="button"
            className={s.btnStart}
            onClick={refresh}
          >
            Try Again
          </button>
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

  if (programInstanceId === null || !prescription || !catalogId || targetSets === 0) {
    return (
      <>
        <Navbar />
        <main className={s.page}>
          <p className={s.banner} role="alert">
            No saved set targets are available for this exercise.
          </p>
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
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 16,
            flexWrap: "wrap",
            marginBottom: 20,
          }}
        >
          <Link href={`/programs/${slug}`} className={s.back}>
            ← {program.name} · Day {day.number}
          </Link>

          <Link
            href={`/programs/${slug}`}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "10px 16px",
              border: "1px solid rgba(255,255,255,0.2)",
              borderRadius: 8,
              color: "inherit",
              textDecoration: "none",
              fontSize: 13,
            }}
          >
            Exit exercise
          </Link>
        </div>

        <header className={s.head}>
          <p className={s.kicker}>
            Week {day.week} · Day {day.number} · Exercise {index + 1} of{" "}
            {list.length}
            {item.role === "accessory" ? " · optional" : ""}
          </p>

          <h1 className={s.h1}>{item.exercise.name}</h1>

          <p className={s.meta}>
            {needsRegression
              ? "Exercise regression required"
              : `${targetSets} prescribed sets`}
            {" · "} {item.exercise.muscle}
            {" · "} {item.exercise.equipment}
          </p>
        </header>

        {needsRegression && (
          <section
            className={s.regressionNavigation}
            aria-label="Regression navigation"
          >
            <div className={s.regressionCopy}>
              <strong>This exercise needs to be adjusted.</strong>
              <p>
                You can leave this exercise and return to your program or move
                to another exercise. Your workout will not be marked complete.
              </p>
            </div>

            <div className={s.regressionActions}>
              <Link href={`/programs/${slug}`} className={s.regressionBack}>
                ← Back to program
              </Link>

              {prev && (
                <Link
                  href={`/programs/${slug}/exercise/${prev.key}`}
                  className={s.regressionSecondary}
                >
                  ← Previous exercise
                </Link>
              )}

              {next && (
                <Link
                  href={`/programs/${slug}/exercise/${next.key}`}
                  className={s.regressionSecondary}
                >
                  Next exercise →
                </Link>
              )}
            </div>
          </section>
        )}

        <div className={s.layout}>
          {/* LEFT: video, details, and posture scans */}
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

          {/* RIGHT: timer and rep counter */}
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

              {allDone ? (
                <p className={s.completedMessage} role="status" aria-live="polite">
                  All sets recorded
                </p>
              ) : (
                <p className={s.reps} role="status" aria-live="polite">
                  {isTimed ? Math.floor(elapsed / 1000) : reps}
                  <small>
                    {" / "}{targetReps} {isTimed ? "sec" : "reps"}
                  </small>
                </p>
              )}

              {!allDone && !isTimed && (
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
                    disabled={allDone || needsRegression}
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

              {requiresWeight && !allDone && (
                <div>
                  <label htmlFor="actual-weight">Actual weight used (kg)</label>
                  <input
                    id="actual-weight"
                    className={s.repInput}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={2000}
                    step="any"
                    value={actualWeight}
                    onChange={(event) => setActualWeight(event.target.value)}
                  />
                  <small>Target: {currentTarget?.target_weight_kg} kg</small>
                </div>
              )}

              <div className={s.repAdjustments}>
                <button
                  type="button"
                  className={s.btnGhost}
                  onClick={() => setReps((current) => Math.max(0, current - 1))}
                  disabled={allDone || isTimed || reps === 0}
                  aria-label="Remove one rep"
                >
                  −1 Rep
                </button>

                <button
                  type="button"
                  aria-label="Count one rep"
                  className={s.btnStart}
                  onClick={() => {
                    if (needsRegression || allDone || isTimed) return;
                    if (reps < targetReps) {
                      setReps((current) => Math.min(current + 1, targetReps));
                    }
                  }}
                  disabled={
                    needsRegression ||
                    allDone ||
                    isTimed ||
                    reps >= targetReps
                  }
                >
                  {needsRegression
                    ? "REGRESSION NEEDED"
                    : allDone
                      ? "DONE"
                      : setComplete
                        ? "SET COMPLETE"
                        : "+1 REP"}
                </button>
              </div>

              <div className={`${s.row} ${s.setActions}`}>
                {!allDone && (
                  <>
                    <button
                      type="button"
                      className={s.btnStart}
                      onClick={nextSet}
                      disabled={
                        needsRegression ||
                        (isTimed ? elapsed < 1000 : reps === 0)
                      }
                    >
                      Finish sets
                    </button>

                    <button
                      type="button"
                      className={s.btnGhost}
                      onClick={skipSet}
                      disabled={needsRegression}
                    >
                      Skip set
                    </button>
                  </>
                )}

                <button
                  type="button"
                  className={s.btnGhost}
                  onClick={() => {
                    setSet(1);
                    setReps(0);
                    setActualWeight("");
                    setRunning(false);
                    setElapsed(0);
                    setCompletedSets([]);
                  }}
                >
                  Reset reps
                </button>
              </div>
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