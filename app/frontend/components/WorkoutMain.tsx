
"use client";

import { useEffect, useMemo, useState } from "react";
import styles from "./WorkoutMain.module.css";

type Named = { id: number; name: string };

type Workout = {
  id: number;
  name: string;
  program_name: string;
  difficulty: string;
  total_minutes: number;
  exercise_count: number;
  muscle_groups: string[];
};

type Exercise = {
  id: number;
  name: string;
  role: string;
  sets: number | null;
  reps: number | null;
  minutes?: number;
  equipment: string[];
  primary_muscles: string[];
};

type WorkoutDetail = Workout & { exercises: Exercise[] };

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api${path}`, { signal });

  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }

  return (await response.json()) as T;
}

export default function WorkoutMain() {
  const [muscles, setMuscles] = useState<Named[]>([]);
  const [muscle, setMuscle] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [maxMinutes, setMaxMinutes] = useState("");
  const [search, setSearch] = useState("");

  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [details, setDetails] = useState<Record<number, WorkoutDetail>>({});
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [loadingDetails, setLoadingDetails] = useState<Record<number, boolean>>(
    {},
  );
  const [detailErrors, setDetailErrors] = useState<Record<number, string>>({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Load available muscle groups.
  useEffect(() => {
    const controller = new AbortController();

    get<Named[]>("/muscle-groups", controller.signal)
      .then(setMuscles)
      .catch((reason) => {
        if (reason instanceof Error && reason.name !== "AbortError") {
          setError("Unable to load muscle group filters.");
        }
      });

    return () => controller.abort();
  }, []);

  // Load workouts on page entry and whenever a filter changes.
  useEffect(() => {
    const controller = new AbortController();

    async function loadWorkouts() {
      setLoading(true);
      setError("");

      const params = new URLSearchParams({ limit: "100" });

      if (muscle) params.set("muscle", muscle);
      if (difficulty) params.set("difficulty", difficulty);
      if (maxMinutes) params.set("max_minutes", maxMinutes);

      try {
        const page = await get<{ items: Workout[]; total: number }>(
          `/workout-sessions?${params}`,
          controller.signal,
        );

        setWorkouts(page.items);
      } catch (reason) {
        if (reason instanceof Error && reason.name !== "AbortError") {
          setError(reason.message);
          setWorkouts([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadWorkouts();

    return () => controller.abort();
  }, [muscle, difficulty, maxMinutes]);

  // Search the workout information and any exercise details already opened.
  const filteredWorkouts = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) return workouts;

    return workouts.filter((workout) => {
      const detail = details[workout.id];

      const searchableText = [
        workout.name,
        workout.program_name,
        ...workout.muscle_groups,
        ...(detail?.exercises.flatMap((exercise) => [
          exercise.name,
          ...exercise.primary_muscles,
          ...exercise.equipment,
        ]) ?? []),
      ]
        .join(" ")
        .toLowerCase();

      return searchableText.includes(term);
    });
  }, [details, search, workouts]);

  async function toggleExpanded(id: number) {
    if (expanded[id]) {
      setExpanded((current) => ({ ...current, [id]: false }));
      return;
    }

    setExpanded((current) => ({ ...current, [id]: true }));

    // Reuse details already fetched for this workout.
    if (details[id] || loadingDetails[id]) return;

    setLoadingDetails((current) => ({ ...current, [id]: true }));
    setDetailErrors((current) => ({ ...current, [id]: "" }));

    try {
      const detail = await get<WorkoutDetail>(`/workout-sessions/${id}`);

      setDetails((current) => ({
        ...current,
        [id]: detail,
      }));
    } catch (reason) {
      setDetailErrors((current) => ({
        ...current,
        [id]:
          reason instanceof Error
            ? reason.message
            : "Unable to load exercises.",
      }));
    } finally {
      setLoadingDetails((current) => ({ ...current, [id]: false }));
    }
  }

  function clearFilters() {
    setMuscle("");
    setDifficulty("");
    setMaxMinutes("");
    setSearch("");
  }

  const hasFilters = Boolean(muscle || difficulty || maxMinutes || search);

  return (
    <section className={styles.catalog}>
      <div className={styles.catalogTop}>
        <label className={styles.search}>
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search workouts..."
            aria-label="Search workouts"
          />
        </label>

        <label className={styles.catalogFilter}>
          <span className={styles.srOnly}>Muscle group</span>
          <select
            value={muscle}
            onChange={(event) => setMuscle(event.target.value)}
          >
            <option value="">All muscle groups</option>
            {muscles.map((item) => (
              <option key={item.id} value={item.name}>
                {item.name}
              </option>
            ))}
          </select>
          <span aria-hidden="true">⌄</span>
        </label>

        <label className={styles.catalogFilter}>
          <span className={styles.srOnly}>Difficulty</span>
          <select
            value={difficulty}
            onChange={(event) => setDifficulty(event.target.value)}
          >
            <option value="">All levels</option>
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
          </select>
          <span aria-hidden="true">⌄</span>
        </label>

        <label className={styles.catalogFilter}>
          <span className={styles.srOnly}>Maximum duration</span>
          <select
            value={maxMinutes}
            onChange={(event) => setMaxMinutes(event.target.value)}
          >
            <option value="">Any length</option>
            <option value="15">Up to 15 min</option>
            <option value="30">Up to 30 min</option>
            <option value="45">Up to 45 min</option>
            <option value="60">Up to 60 min</option>
          </select>
          <span aria-hidden="true">⌄</span>
        </label>

        {hasFilters && (
          <button
            className={styles.clearButton}
            type="button"
            onClick={clearFilters}
          >
            Clear
          </button>
        )}
      </div>

      <div className={styles.catalogSummary}>
        <span>WORKOUT LIBRARY</span>
        <span>
          {loading ? "LOADING..." : `${filteredWorkouts.length} RESULTS`}
        </span>
      </div>

      {error && (
        <p className={`${styles.message} ${styles.error}`} role="alert">
          {error}
        </p>
      )}

      {loading && (
        <p className={styles.message} role="status">
          Loading workouts...
        </p>
      )}

      {!loading && !error && filteredWorkouts.length === 0 && (
        <div className={styles.emptyState}>
          <span aria-hidden="true">⌕</span>
          <strong>No matching workouts</strong>
          <p>Try another search or adjust your filters.</p>
          {hasFilters && (
            <button type="button" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      )}

      <div className={styles.workoutList}>
        {filteredWorkouts.map((workout, index) => {
          const detail = details[workout.id];
          const isExpanded = Boolean(expanded[workout.id]);
          const isBeginner =
            workout.difficulty.toLowerCase() === "beginner";

          return (
            <article className={styles.workoutCard} key={workout.id}>
              <button
                className={styles.workoutButton}
                type="button"
                onClick={() => toggleExpanded(workout.id)}
                aria-expanded={isExpanded}
              >
                <span className={styles.workoutNumber}>
                  {String(index + 1).padStart(2, "0")}
                </span>

                <span className={styles.workoutInfo}>
                  <span className={styles.programName}>
                    {workout.program_name || "ASCENDA WORKOUT"}
                  </span>
                  <strong>{workout.name}</strong>
                  <span className={styles.muscleNames}>
                    {workout.muscle_groups.join(" · ") || "Full body"}
                  </span>
                </span>

                <span
                  className={`${styles.difficulty} ${
                    isBeginner ? styles.beginner : styles.intermediate
                  }`}
                >
                  {workout.difficulty}
                </span>

                <span className={styles.duration}>
                  {workout.total_minutes} MIN
                </span>

                <span className={styles.exerciseCount}>
                  {workout.exercise_count} EX
                </span>

                <span className={styles.expandIcon} aria-hidden="true">
                  {isExpanded ? "−" : "+"}
                </span>
              </button>

              {isExpanded && (
                <div className={styles.exerciseDetails}>
                  <div className={styles.detailHeading}>
                    <span>WORKOUT BREAKDOWN</span>
                    {detail && (
                      <span>{detail.exercises.length} EXERCISES</span>
                    )}
                  </div>

                  {loadingDetails[workout.id] && (
                    <p className={styles.detailMessage}>
                      Loading exercises...
                    </p>
                  )}

                  {detailErrors[workout.id] && (
                    <div className={styles.detailError} role="alert">
                      {detailErrors[workout.id]}
                      <button
                        type="button"
                        onClick={() => {
                          setDetails((current) => {
                            const next = { ...current };
                            delete next[workout.id];
                            return next;
                          });
                          setExpanded((current) => ({
                            ...current,
                            [workout.id]: false,
                          }));
                        }}
                      >
                        Close and retry
                      </button>
                    </div>
                  )}

                  {detail?.exercises.map((exercise, exerciseIndex) => (
                    <div
                      className={styles.exerciseRow}
                      key={exercise.id}
                    >
                      <span className={styles.exerciseNumber}>
                        {String(exerciseIndex + 1).padStart(2, "0")}
                      </span>

                      <span className={styles.exerciseInfo}>
                        <strong>{exercise.name}</strong>
                        <small>
                          {exercise.role}
                          {exercise.primary_muscles.length
                            ? ` · ${exercise.primary_muscles.join(", ")}`
                            : ""}
                        </small>
                        <small>
                          {exercise.equipment.length
                            ? exercise.equipment.join(", ")
                            : "Equipment not specified"}
                        </small>
                      </span>

                      <span className={styles.setsReps}>
                        {exercise.sets != null && exercise.reps != null
                          ? `${exercise.sets} × ${exercise.reps}`
                          : exercise.minutes != null
                            ? `${exercise.minutes} MIN`
                            : "—"}
                      </span>
                    </div>
                  ))}

                  {detail && detail.exercises.length === 0 && (
                    <p className={styles.detailMessage}>
                      No exercises are listed for this workout.
                    </p>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      <div className={styles.catalogFooter}>
        <span>DATABASE / WGER</span>
        <span>{loading ? "—" : `${filteredWorkouts.length} WORKOUTS`}</span>
      </div>
    </section>
  );
}
