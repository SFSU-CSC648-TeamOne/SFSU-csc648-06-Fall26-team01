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
  const uid = user?.id ?? "guest";
  const program = getProgram(slug)!;

  // Retrieve the user's existing enrollment ID.
  const [programInstanceId, setProgramInstanceId] =
    useState<number | null>(null);
  const [instanceLoading, setInstanceLoading] = useState(true);
  const [instanceError, setInstanceError] = useState("");
  const [instanceRefreshKey, setInstanceRefreshKey] = useState(0);

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      setProgramInstanceId(null);
      setInstanceLoading(false);
      setInstanceError("");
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
          (prescription) =>
            prescription.program_slug === slug &&
            prescription.program_instance_id !== null,
        );

        if (active) {
          setProgramInstanceId(match?.program_instance_id ?? null);
        }
      } catch (error) {
        if (active) {
          setInstanceError(
            error instanceof Error
              ? error.message
              : "Unable to load your program enrollment.",
          );
          setProgramInstanceId(null);
        }
      } finally {
        if (active) setInstanceLoading(false);
      }
    }

    void loadProgramInstance();

    return () => {
      active = false;
    };
  }, [slug, authLoading, user, instanceRefreshKey]);

  const templateDays = useMemo(() => buildSchedule(program), [program]);

  const {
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

  const [catalogExerciseId, setCatalogExerciseId] =
    useState<number | null>(null);

  type RecordedSet = {
    set_number: number;
    reps: number | null;
    duration_seconds: number | null;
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

  // Find the matching exercise in the backend.
  useEffect(() => {
    if (!item) return;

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
  }, [item]);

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
  const targetSets = item?.sets ?? 3;
  const targetReps = item?.reps ?? 10;

  const isTimed =
    item?.exercise.id === "plank" || item?.exercise.id === "wall-sit";

  const needsRegression = targetReps <= 0;

  const [set, setSet] = useState(1);
  const [reps, setReps] = useState(0);

  // Reset state when moving to a new exercise.
  useEffect(() => {
    setSet(1);
    setReps(0);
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
    if (allDone || needsRegression) return;

    const actualSeconds = Math.floor(elapsed / 1000);
    const hasPerformance = isTimed ? actualSeconds > 0 : reps > 0;

    if (!hasPerformance) return;

    const result: RecordedSet = {
      set_number: set,
      reps: isTimed ? null : reps,
      duration_seconds: isTimed ? actualSeconds : null,
      status: "completed",
    };

    setCompletedSets((current) => [...current, result]);
    setSet((current) => current + 1);
    setReps(0);
    setElapsed(0);
    setRunning(false);
  };

  const skipSet = () => {
    if (allDone || needsRegression) return;

    setCompletedSets((current) => [
      ...current,
      {
        set_number: set,
        reps: null,
        duration_seconds: null,
        status: "skipped",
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

    if (setComplete && !allDone) {
      setsToSave.push({
        set_number: set,
        reps: isTimed ? null : reps,
        duration_seconds: isTimed ? Math.floor(elapsed / 1000) : null,
        status: "completed",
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
          program_day: day.number,
          entries: setsToSave.map((completedSet) => ({
            exercise_id: catalogExerciseId,
            set_number: completedSet.set_number,
            reps: completedSet.reps,
            duration_seconds: completedSet.duration_seconds,
            status: completedSet.status,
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
    slug,
    authLoading,
    uid,
    list,
    index,
    router,
  ]);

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
            onClick={() => {
              refresh();
              setInstanceRefreshKey((current) => current + 1);
            }}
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
              : `${item.sets} sets × ${item.reps} ${
                  isTimed ? "seconds" : "reps"
                }`}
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

              <p className={s.reps} role="status" aria-live="polite">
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