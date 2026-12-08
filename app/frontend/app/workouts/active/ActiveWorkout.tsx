
"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import Navbar from "../../../components/Navbar";
import { api, useRequireAuth } from "../../../lib/auth";
import type {
  PerformanceSet,
  PrescriptionTarget,
  WorkoutSubmission,
} from "../../../lib/workoutTypes";

import s from "../../screens.module.css";

type Exercise = {
  id: number;
  exercise_id?: number;
  name: string;
  role: string;
  sets: number | null;
  reps: number | null;
};

type Detail = {
  id: number;
  name: string;
  exercises: Exercise[];
};

type PrescriptionDetail = {
  id: number;
  program_instance_id: number | null;
  program_slug: string;
  program_week: number;
  program_day: number;
  workout_session_id: number | null;
  sets: PrescriptionTarget[];
};

function clock(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;

  return `${String(minutes).padStart(2, "0")}:${String(
    remaining
  ).padStart(2, "0")}`;
}

export default function ActiveWorkout() {
  useRequireAuth();

  const router = useRouter();
  const params = useSearchParams();

  
const sessionId = params.get("sessionId") ?? params.get("session");
const prescriptionId =
  params.get("prescriptionId") ?? params.get("prescription");


  const [workout, setWorkout] = useState<Detail | null>(null);
  const [prescription, setPrescription] =
    useState<PrescriptionDetail | null>(null);

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const [exerciseIndex, setExerciseIndex] = useState(0);

  const [results, setResults] = useState<
    Record<number, PerformanceSet[]>
  >({});

  const [reps, setReps] = useState("");
  const [weight, setWeight] = useState("");
  const [duration, setDuration] = useState("");

  const [seconds, setSeconds] = useState(0);
  const [saving, setSaving] = useState(false);

  const started = useRef(new Date());

  useEffect(() => {
    let active = true;

    setWorkout(null);
    setPrescription(null);
    setResults({});
    setExerciseIndex(0);
    setReps("");
    setWeight("");
    setDuration("");
    setError("");
    setLoading(true);
    setSeconds(0);
    started.current = new Date();

    if (!sessionId) {
      setError("No workout selected. Pick one from Programs.");
      setLoading(false);
      return;
    }

    async function loadWorkout() {
      try {
        const detail = await api<Detail>(
          `/workout-sessions/${sessionId}`
        );
        
        if (!active) return;

        if (prescriptionId) {
          const prescribed = await api<PrescriptionDetail>(
            `/adaptations/planned-prescriptions/${prescriptionId}`,
          );

          if (!active) return;

          if (
            prescribed.workout_session_id !== null &&
            prescribed.workout_session_id !== detail.id
          ) {
            throw new Error(
              "This prescription belongs to a different workout session.",
            );
          }

          setPrescription(prescribed);
        }

        setWorkout(detail);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load workout."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadWorkout();

    return () => {
      active = false;
    };
  }, [sessionId, prescriptionId]);

  useEffect(() => {
    const timer = setInterval(() => {
      setSeconds(
        Math.max(
          0,
          Math.floor(
            (Date.now() - started.current.getTime()) / 1000
          )
        )
      );
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  const current = workout?.exercises[exerciseIndex];

  const exerciseId = current
    ? current.exercise_id ?? current.id
    : null;

  const prescribedSets = prescription?.sets.filter(
    (item) => item.exercise_id === exerciseId
  ) ?? [];

  const savedSets = results[exerciseIndex] ?? [];

  const targetSets = prescription
    ? prescribedSets.length
    : Math.max(1, current?.sets ?? 1);

  const currentSetNumber = savedSets.length + 1;

  const currentTarget = prescribedSets.find(
    (item) => item.set_number === currentSetNumber
  );

  // Actual resistance is required for externally loaded
  // prescriptions, even when their weight target is pending.
  const requiresWeight =
    currentTarget?.load_basis === "external" ||
    currentTarget?.load_basis === "added";

  const prescribedWeight = currentTarget?.target_weight_kg ?? null;

  const exerciseComplete = savedSets.length >= targetSets;

  const allEntries = workout
    ? workout.exercises.flatMap((_, index) => results[index] ?? [])
    : [];

  const completedCount = allEntries.filter(
    (entry) => entry.status === "completed"
  ).length;

  function moveToExercise(index: number) {
    if (!workout) return;

    if (index < 0 || index >= workout.exercises.length) return;

    setExerciseIndex(index);
    setReps("");
    setWeight("");
    setDuration("");
    setError("");
  }

  function saveSet(status: "completed" | "skipped") {
    if (!current || exerciseComplete || saving) return;

    let actualReps: number | null = null;
    let actualWeight: number | null = null;
    let actualDuration: number | null = null;

    if (status === "completed") {
      const durationTarget =
        currentTarget?.target_duration_seconds ?? null;

      if (durationTarget !== null) {
        if (duration.trim() === "") {
          setError("Enter the actual duration completed.");
          return;
        }

        const parsedDuration = Number(duration);

        if (
          !Number.isInteger(parsedDuration) ||
          parsedDuration < 0 ||
          parsedDuration > 86400
        ) {
          setError("Duration must be between 0 and 86400 seconds.");
          return;
        }

        actualDuration = parsedDuration;
      } else {
        if (reps.trim() === "") {
          setError("Enter the actual repetitions completed.");
          return;
        }

        const parsedReps = Number(reps);

        if (
          !Number.isInteger(parsedReps) ||
          parsedReps < 0 ||
          parsedReps > 1000
        ) {
          setError("Repetitions must be between 0 and 1000.");
          return;
        }

        actualReps = parsedReps;
      }

      if (requiresWeight && weight.trim() === "") {
        setError("Enter the actual weight used in kilograms.");
        return;
      }
      
      if (weight.trim() !== "") {
        const parsedWeight = Number(weight);

        if (
          !Number.isFinite(parsedWeight) ||
          parsedWeight < 0 ||
          parsedWeight > 2000
        ) {
          setError("Enter a valid weight in kilograms.");
          return;
        }

        actualWeight = parsedWeight;
      }
    }

    const entry: PerformanceSet = {
      exercise_id: exerciseId!,
      set_number: currentSetNumber,
      reps: actualReps,
      weight_kg: actualWeight,
      duration_seconds: actualDuration,
      status,

      prescription_set_id: currentTarget?.id ??
        currentTarget?.prescription_set_id ?? null,

      observation_type: "training",
      load_basis: currentTarget?.load_basis ?? null,
      is_user_modified:
        status === "completed" &&
        currentTarget != null &&
        (
          (actualReps !== null &&
            actualReps !== currentTarget.target_reps) ||
          (actualDuration !== null &&
            actualDuration !== currentTarget.target_duration_seconds) ||
          (actualWeight !== null &&
            actualWeight !== currentTarget.target_weight_kg)
        ),
    };

    setResults((previous) => ({
      ...previous,
      [exerciseIndex]: [
        ...(previous[exerciseIndex] ?? []),
        entry,
      ],
    }));

    setReps("");
    setDuration("");
    setError("");
  }

  function undoLastSet() {
    if (savedSets.length === 0 || saving) return;

    const last = savedSets[savedSets.length - 1];

    setResults((previous) => ({
      ...previous,
      [exerciseIndex]: savedSets.slice(0, -1),
    }));

    setReps(
      last.status === "completed" && last.reps !== null
        ? String(last.reps)
        : ""
    );

    setWeight(
      last.weight_kg !== null && last.weight_kg !== undefined
        ? String(last.weight_kg)
        : ""
    );

    setDuration(
      last.duration_seconds != null
        ? String(last.duration_seconds)
        : ""
    );

    setError("");
  }

  async function finishWorkout() {
    if (!workout || saving) return;

    if (allEntries.length === 0) {
      setError("Record at least one set before saving.");
      return;
    }

    if (
      reps.trim() !== "" ||
      duration.trim() !== "" ||
      weight.trim() !== ""
    ) {
      setError(
        "You have unsaved values. Save or clear the current set first."
      );
      return;
    }

    setSaving(true);
    setError("");

    const payload: WorkoutSubmission = {
      workout_session_id: workout.id,
      performed_at: started.current.toISOString(),

      duration_minutes: Math.min(
        600,
        Math.max(1, Math.round(seconds / 60))
      ),

      program_slug: prescription?.program_slug ?? null,
      program_week: prescription?.program_week ?? null,
      program_day: prescription?.program_day ?? null,

      entries: allEntries,
    };

    try {
      await api("/workout-records", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      router.push("/history");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save workout."
      );

      setSaving(false);
    }
  }

  return (
    <main className={s.page}>
      <Navbar />

      <div className={s.wrap}>
        <p className={s.kicker}>Active workout</p>

        {loading && (
          <p className={s.muted}>Loading workout...</p>
        )}

        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}

        {workout && (
          <>
            <h1 className={s.h1}>{workout.name}</h1>

            <p className={s.timer} aria-label="Elapsed time">
              {clock(seconds)}
            </p>

            <p className={s.muted}>
              {completedCount} completed sets recorded
            </p>
          </>
        )}

        {current && (
          <section className={s.card}>
            <p className={s.kicker}>
              Exercise {exerciseIndex + 1} of{" "}
              {workout?.exercises.length}
            </p>

            <h2>{current.name}</h2>

            <p className={s.muted}>
              {prescription
                ? `Prescribed: ${targetSets} sets`
                : `Session target: ${targetSets} sets`}
            </p>

            {currentTarget && (
              <div className={s.muted}>
                <p>
                  Set {currentSetNumber} target:
                  {prescribedWeight !== null
                    ? ` · ${prescribedWeight} kg`
                    : requiresWeight
                      ? " · Self-selected resistance"
                      : ""}
                  {currentTarget.target_duration_seconds != null
                    ? ` ${currentTarget.target_duration_seconds} seconds`
                    : ""}
                  {currentTarget.target_weight_kg != null
                    ? ` · ${currentTarget.target_weight_kg} kg`
                    : ""}
                </p>
              </div>
            )}

            <p className={s.muted}>
              Recorded: {savedSets.length} / {targetSets} sets
            </p>

            {!exerciseComplete ? (
              <>
                <h3>Set {currentSetNumber}</h3>

                {currentTarget?.target_duration_seconds != null ? (
                  <div className={s.field}>
                    <label htmlFor="actual-duration">
                      Actual duration (seconds)
                    </label>

                    <input
                      id="actual-duration"
                      className={s.input}
                      type="number"
                      min={0}
                      max={86400}
                      step={1}
                      value={duration}
                      disabled={saving}
                      onChange={(event) =>
                        setDuration(event.target.value)
                      }
                      placeholder={`Target: ${currentTarget.target_duration_seconds}`}
                    />
                  </div>
                ) : (
                  <div className={s.field}>
                    <label htmlFor="actual-reps">
                      Actual repetitions
                    </label>

                    <input
                      id="actual-reps"
                      className={s.input}
                      type="number"
                      min={0}
                      max={1000}
                      step={1}
                      value={reps}
                      disabled={saving}
                      onChange={(event) =>
                        setReps(event.target.value)
                      }
                      placeholder={
                        currentTarget?.target_reps != null
                          ? `Target: ${currentTarget.target_reps}`
                          : "Repetitions"
                      }
                    />
                  </div>
                )}
                <div className={s.field}>
                  <label htmlFor="actual-weight">
                    {requiresWeight
                      ? "Actual weight used (kg)"
                      : "Weight used (kg, optional)"}
                  </label>

                  <input
                    id="actual-weight"
                    className={s.input}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={2000}
                    step="any"
                    value={weight}
                    disabled={saving}
                    onChange={(event) =>
                      setWeight(event.target.value)
                    }
                    placeholder={
                      prescribedWeight !== null
                        ? `Target: ${prescribedWeight}`
                        : "Weight in kg"
                    }
                  />

                  {requiresWeight && prescribedWeight === null && (
                    <small className={s.muted}>
                      No prescribed weight yet. Choose an appropriate resistance.
                    </small>
                  )}
                </div>

                <div className={s.actions}>
                  <button
                    type="button"
                    className={s.btn}
                    onClick={() => saveSet("completed")}
                    disabled={saving}
                  >
                    Save set
                  </button>

                  <button
                    type="button"
                    className={`${s.btn} ${s.btnGhost}`}
                    onClick={() => saveSet("skipped")}
                    disabled={saving}
                  >
                    Skip set
                  </button>
                </div>
              </>
            ) : (
              <p className={s.muted} role="status">
                All prescribed sets have been recorded.
              </p>
            )}

            {savedSets.length > 0 && (
              <div style={{ marginTop: 24 }}>
                <h3>Recorded sets</h3>

                {savedSets.map((entry) => (
                  <p
                    key={`${entry.exercise_id}-${entry.set_number}`}
                    className={s.muted}
                  >
                    Set {entry.set_number}:{" "}
                    {entry.status === "skipped"
                      ? "Skipped"
                      : entry.duration_seconds != null
                        ? `${entry.duration_seconds} seconds`
                        : `${entry.reps} reps`}
                    {entry.weight_kg != null
                      ? ` · ${entry.weight_kg} kg`
                      : ""}
                    {entry.prescription_set_id
                      ? " · Linked to prescription"
                      : ""}
                    {entry.is_user_modified
                      ? " · Modified"
                      : ""}
                  </p>
                ))}

                <button
                  type="button"
                  className={`${s.btn} ${s.btnGhost}`}
                  onClick={undoLastSet}
                  disabled={saving}
                >
                  Undo last set
                </button>
              </div>
            )}

            <div className={s.actions} style={{ marginTop: 24 }}>
              <Link
                href={`/exercises/${current.id}`}
                target="_blank"
                className={`${s.btn} ${s.btnGhost}`}
              >
                Watch demo
              </Link>
            </div>
          </section>
        )}

        {workout && (
          <>
            <div className={s.actions} style={{ marginTop: 24 }}>
              <button
                type="button"
                className={`${s.btn} ${s.btnGhost}`}
                disabled={exerciseIndex === 0 || saving}
                onClick={() =>
                  moveToExercise(exerciseIndex - 1)
                }
              >
                Previous exercise
              </button>

              <button
                type="button"
                className={s.btn}
                disabled={
                  exerciseIndex >= workout.exercises.length - 1 ||
                  saving
                }
                onClick={() =>
                  moveToExercise(exerciseIndex + 1)
                }
              >
                Next exercise
              </button>
            </div>

            <div className={s.actions} style={{ marginTop: 32 }}>
              <button
                type="button"
                className={`${s.btn} ${s.btnGreen}`}
                onClick={finishWorkout}
                disabled={saving || allEntries.length === 0}
              >
                {saving ? "Saving..." : "Finish and save"}
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
