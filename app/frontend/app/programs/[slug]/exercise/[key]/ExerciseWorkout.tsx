"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import Navbar from "../../../../../components/Navbar";
import { api, useAuth } from "../../../../../lib/auth";
import { writeLast,
} from "../../../../../lib/programProgress";
import {
  buildSchedule,
  CATALOG_IDS,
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

const ExerciseSceneViewer = dynamic(
  () => import("../../../../../components/ExerciseSceneViewer"),
  {
    ssr: false,
    loading: () => (
      <div className={s.empty}>
        Loading 3D demonstration...
      </div>
    ),
  },
);

type Scan = {
  position: number;
  label: string;
  description?: string | null;
  model_url?: string | null;
};

type Model = {
  model_url?: string | null;
  animation_url?: string | null;
  video_url?: string | null;
  animation_name?: string | null;
  credit?: string | null;
};

type MediaMode = "video" | "interactive";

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

  // Retrieve the user's existing enrollment ID.
  const templateDays = useMemo(() => buildSchedule(program), [program]);
  const {
    days,
    loading: baselineLoading,
    error: baselineError,
    programInstanceId,
    refresh,
  } = useProgramPrescription(
    program,
    templateDays,
    user?.id ?? null,
    authLoading,
  );

  const day = days.find((d) =>
    d.exercises.some((e) => e.key === exKey),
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
  const catalogId = item ? CATALOG_IDS[item.exercise.id] : undefined;
  const isStaticPosture = catalogId === 928;

  // ---- media from the backend ----
  const [model, setModel] = useState<Model | null>(null);
  const [scans, setScans] = useState<Scan[]>([]);
  const [mediaMode, setMediaMode] = useState<MediaMode>("video");
  const [videoFailed, setVideoFailed] = useState(false);

  type RecordedSet = {
    exercise_id: number;
    prescription_set_id: number;
    set_number: number;
    reps: number | null;
    duration_seconds: number | null;
    weight_kg: number | null;
    load_basis: string;
    status: "completed" | "skipped";
  };

  const [completedSets, setCompletedSets] = useState<RecordedSet[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [mediaLoading, setMediaLoading] = useState(true);

useEffect(() => {
  let live = true;

  setModel(null);
  setScans([]);
  setVideoFailed(false);

  if (!catalogId) {
    setMediaLoading(false);
    return;
  }

  setMediaLoading(true);

  async function loadMedia() {
    try {
      const [media, postureScans] = await Promise.all([
        api<Model>(
          `/exercises/${catalogId}/model`,
        ).catch(() => null),

        api<Scan[]>(
          `/exercises/${catalogId}/scans`,
        ).catch(() => [] as Scan[]),
      ]);

      if (live) {
        setModel(media);
        setScans(postureScans);
      }
    } finally {
      if (live) {
        setMediaLoading(false);
      }
    }
  }

  void loadMedia();

  return () => {
    live = false;
  };
}, [catalogId]);

  // WGER exercise details.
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

  const prescription = day?.prescription;
  const targetSets = item?.plannedSets?.length ?? 0;
  const currentTarget = item?.plannedSets?.[set - 1];
  const targetReps = currentTarget?.target_duration_seconds ??
  currentTarget?.target_reps ?? 0;
  const isTimed = currentTarget?.target_duration_seconds != null;
  const needsRegression = item?.reps === 0;
// Resistance classification determines whether actual weight
// is required, even when the prescribed weight is pending.
const requiresWeight =
  currentTarget?.load_basis === "external" ||
  currentTarget?.load_basis === "added";

const prescribedWeight = currentTarget?.target_weight_kg ?? null;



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
      load_basis: currentTarget.load_basis,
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
      if (!item || !day || !prescription || programInstanceId === null ||
        needsRegression || saving) return;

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

      if (user) {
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
          <p className={s.banner} role="alert">
            {baselineError}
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

  if (programInstanceId === null || !prescription || targetSets === 0) {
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
    )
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
            <section
              className={s.card}
              aria-label="Exercise demonstration"
            >
              <div className={s.cardTop}>
                <span>EXERCISE DEMONSTRATION</span>
                <span>
                  {mediaMode === "interactive"
                    ? "DRAG TO ROTATE"
                    : "VIDEO"}
                </span>
              </div>

              <div
                className={s.mediaToggle}
                role="group"
                aria-label="Demonstration mode"
              >
                <button
                  type="button"
                  className={
                    mediaMode === "video"
                      ? s.mediaToggleActive
                      : s.mediaToggleButton
                  }
                  aria-pressed={mediaMode === "video"}
                  onClick={() => setMediaMode("video")}
                >
                  Video
                </button>

                <button
                  type="button"
                  className={
                    mediaMode === "interactive"
                      ? s.mediaToggleActive
                      : s.mediaToggleButton
                  }
                  aria-pressed={mediaMode === "interactive"}
                  onClick={() => setMediaMode("interactive")}
                >
                  Interactive 3D
                </button>
              </div>

              {mediaLoading ? (
                <div className={s.videoEmpty}>
                  Loading demonstration...
                </div>
              ) : mediaMode === "video" ? (
                model?.video_url && !videoFailed ? (
                  <video
                    key={model.video_url}
                    className={s.video}
                    src={model.video_url}
                    controls
                    playsInline
                    loop
                    preload="metadata"
                    onError={() => setVideoFailed(true)}
                  />
                ) : (
                  <div className={s.videoEmpty}>
                    File not loaded
                  </div>
                )
              ) : (
                <ExerciseSceneViewer
                  environmentUrl={model?.model_url}
                  animationUrl={model?.animation_url}
                  animationName={model?.animation_name}
                />
              )}

              {model?.credit && (
                <div className={s.cap}>
                  <small>{model.credit}</small>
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
              <h2 className={s.h2}>
                Niantic 3D posture scans
              </h2>
              <div
                className={
                  isStaticPosture
                    ? `${s.scanGrid} ${s.scanGridStatic}`
                    : s.scanGrid
                }
              >
                {(isStaticPosture ? [1] : [1, 2]).map((position) => {
                  const sc = scans.find(
                    (scan) => scan.position === position,
                  );
                  return (
                    <div className={s.card} key={position}>
                      <div className={s.cardTop}>
                        <span>NIANTIC 3D SCAN</span>
                        <span>DRAG TO ROTATE</span>
                      </div>

                      {mediaLoading ? (
                        <div className={s.scanEmpty}>
                          Loading scan...
                        </div>
                      ) : (
                        <ScanViewer url={sc?.model_url} />
                      )}
                      <div className={s.cap}>
                        <b>
                          {isStaticPosture
                            ? "Static position"
                            : `${position} ${
                                position === 1
                                  ? "Top position"
                                  : "Bottom position"
                              }`}
                        </b>
                        {sc?.description && (
                          <small>{sc.description}</small>
                        )}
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

              <p className={s.reps} role="status" aria-live="polite">
                {allDone ? (
                  "All sets recorded"
                ) : (
                  <>
                    {isTimed ? Math.floor(elapsed / 1000) : reps}
                    <small>
                      {" / "}{targetReps} {isTimed ? "sec" : "reps"}
                    </small>
                  </>
                )}
              </p>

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
    <label htmlFor="actual-weight">
      Actual weight used (kg)
    </label>

    <input
      id="actual-weight"
      className={s.repInput}
      type="number"
      inputMode="decimal"
      min={0}
      max={2000}
      step="any"
      value={actualWeight}
      disabled={allDone || needsRegression}
      onChange={(event) => setActualWeight(event.target.value)}
    />

    <small>
      {prescribedWeight !== null
        ? `Target: ${prescribedWeight} kg`
        : "No prescribed weight yet. Choose an appropriate resistance."}
    </small>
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