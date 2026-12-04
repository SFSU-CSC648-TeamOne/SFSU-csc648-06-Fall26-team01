
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Named = { id: number; name: string };

type Workout = {
  id: number;
  name: string;
  program_name: string;
  difficulty: string;
  total_minutes: number;
  muscle_groups: string[];
};

type Exercise = {
  id: number;
  name: string;
  role: string;
  sets: number | null;
  reps: number | null;
  equipment: string[];
  primary_muscles: string[];
};

type Detail = Workout & { exercises: Exercise[] };

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`/api${path}`, { signal });

  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText}`);
  }

  return (await res.json()) as T;
}

export default function WorkoutsPage() {
  const [muscles, setMuscles] = useState<Named[]>([]);
  const [muscle, setMuscle] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [maxMinutes, setMaxMinutes] = useState("");

  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [total, setTotal] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [details, setDetails] = useState<Record<number, Detail>>({});
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [detailLoading, setDetailLoading] = useState<Record<number, boolean>>(
    {},
  );
  const [detailErrors, setDetailErrors] = useState<Record<number, string>>({});

  useEffect(() => {
    const controller = new AbortController();

    get<Named[]>("/muscle-groups", controller.signal)
      .then(setMuscles)
      .catch((e) => {
        if (e.name !== "AbortError") {
          setError("Unable to load muscle groups.");
        }
      });

    return () => controller.abort();
  }, []);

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
        setTotal(page.total);
      } catch (e) {
        if (e instanceof Error && e.name !== "AbortError") {
          setError(e.message);
          setWorkouts([]);
          setTotal(0);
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

  async function toggleExercises(id: number) {
    if (expanded[id]) {
      setExpanded((current) => ({ ...current, [id]: false }));
      return;
    }

    setExpanded((current) => ({ ...current, [id]: true }));

    if (details[id]) return;

    setDetailLoading((current) => ({ ...current, [id]: true }));
    setDetailErrors((current) => ({ ...current, [id]: "" }));

    try {
      const detail = await get<Detail>(`/workout-sessions/${id}`);
      setDetails((current) => ({ ...current, [id]: detail }));
    } catch (e) {
      setDetailErrors((current) => ({
        ...current,
        [id]: e instanceof Error ? e.message : "Unable to load exercises.",
      }));
    } finally {
      setDetailLoading((current) => ({ ...current, [id]: false }));
    }
  }

  function clearFilters() {
    setMuscle("");
    setDifficulty("");
    setMaxMinutes("");
  }

  const hasFilters = muscle || difficulty || maxMinutes;

  return (
    <main className="workouts-page">
      <div className="page-container">
        <nav className="page-navigation" aria-label="Page navigation">
          <Link href="/" className="home-link">
            <span aria-hidden="true">←</span>
            <span>Back to Home</span>
          </Link>
        </nav>

        <header className="page-header">
          <div className="eyebrow">
            <span className="status-dot" />
            ASCENDA / WORKOUT LIBRARY
          </div>

          <h1>
            Find your next
            <span> workout.</span>
          </h1>

          <p>
            Explore workouts built from exercise data. Filter by muscle group,
            difficulty, and available time.
          </p>
        </header>

        <section className="filter-panel">
          <div className="filter-heading">
            <div>
              <span className="section-label">01 / DISCOVER</span>
              <h2>Find a workout</h2>
            </div>

            {hasFilters && (
              <button className="clear-button" onClick={clearFilters}>
                Clear filters ↗
              </button>
            )}
          </div>

          <div className="filter-grid">
            <label className="filter-field">
              <span>MUSCLE GROUP</span>
              <select
                value={muscle}
                onChange={(e) => setMuscle(e.target.value)}
              >
                <option value="">All muscle groups</option>
                {muscles.map((m) => (
                  <option key={m.id} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="filter-field">
              <span>DIFFICULTY</span>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
              >
                <option value="">All levels</option>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
              </select>
            </label>

            <label className="filter-field">
              <span>AVAILABLE TIME</span>
              <select
                value={maxMinutes}
                onChange={(e) => setMaxMinutes(e.target.value)}
              >
                <option value="">Any duration</option>
                <option value="15">Up to 15 minutes</option>
                <option value="30">Up to 30 minutes</option>
                <option value="45">Up to 45 minutes</option>
                <option value="60">Up to 60 minutes</option>
              </select>
            </label>
          </div>
        </section>

        <section className="results-section">
          <div className="results-heading">
            <div>
              <span className="section-label">02 / YOUR RESULTS</span>
              <h2>Workout library</h2>
            </div>

            <span className="result-count">
              {loading ? "LOADING..." : `${total} WORKOUTS`}
            </span>
          </div>

          {error && (
            <div className="message error-message" role="alert">
              <strong>Something went wrong.</strong>
              <p>{error}</p>
            </div>
          )}

          {loading && !error && (
            <div className="message loading-message" role="status">
              <span className="spinner" />
              Finding workouts for you...
            </div>
          )}

          {!loading && !error && workouts.length === 0 && (
            <div className="empty-state">
              <span className="empty-icon">⌕</span>
              <h3>No workouts found</h3>
              <p>Try changing your filters to see more workouts.</p>
              <button className="primary-button" onClick={clearFilters}>
                Clear all filters
              </button>
            </div>
          )}

          {!loading && !error && workouts.length > 0 && (
            <div className="workout-grid">
              {workouts.map((workout, index) => (
                <article className="workout-card" key={workout.id}>
                  <div className="card-top">
                    <span className="card-number">
                      {String(index + 1).padStart(2, "0")}
                    </span>

                    <span
                      className={`difficulty ${workout.difficulty.toLowerCase() === "beginner"
                        ? "beginner"
                        : "intermediate"
                        }`}
                    >
                      {workout.difficulty}
                    </span>
                  </div>

                  <div className="card-content">
                    <span className="program-name">
                      {workout.program_name || "ASCENDA WORKOUT"}
                    </span>

                    <h3>{workout.name}</h3>

                    <div className="workout-meta">
                      <span>◷ {workout.total_minutes} min</span>
                      <span>◆ {workout.muscle_groups.length} muscle groups</span>
                    </div>

                    <div className="muscle-tags">
                      {workout.muscle_groups.map((group) => (
                        <span key={group}>{group}</span>
                      ))}
                    </div>
                  </div>

                  <button
                    className={`exercise-button ${expanded[workout.id] ? "active" : ""
                      }`}
                    onClick={() => toggleExercises(workout.id)}
                    aria-expanded={!!expanded[workout.id]}
                  >
                    {expanded[workout.id]
                      ? "Hide exercises"
                      : "Explore exercises"}
                    <span>{expanded[workout.id] ? "−" : "+"}</span>
                  </button>

                  {expanded[workout.id] && (
                    <div className="exercise-panel">
                      <div className="exercise-panel-heading">
                        <span>WORKOUT BREAKDOWN</span>
                        {details[workout.id] && (
                          <span>
                            {details[workout.id].exercises.length} EXERCISES
                          </span>
                        )}
                      </div>

                      {detailLoading[workout.id] && (
                        <p className="detail-message">Loading exercises...</p>
                      )}

                      {detailErrors[workout.id] && (
                        <div className="detail-error">
                          {detailErrors[workout.id]}
                          <button onClick={() => toggleExercises(workout.id)}>
                            Close
                          </button>
                        </div>
                      )}

                      {details[workout.id]?.exercises.map((exercise, i) => (
                        <div className="exercise-row" key={exercise.id}>
                          <span className="exercise-index">
                            {String(i + 1).padStart(2, "0")}
                          </span>

                          <div className="exercise-info">
                            <strong>{exercise.name}</strong>
                            <span>
                              {exercise.role}
                              {exercise.primary_muscles.length
                                ? ` · ${exercise.primary_muscles.join(", ")}`
                                : ""}
                            </span>

                            <small>
                              {exercise.equipment.length
                                ? exercise.equipment.join(", ")
                                : "Equipment not specified"}
                            </small>
                          </div>

                          <span className="sets-reps">
                            {exercise.sets != null && exercise.reps != null
                              ? `${exercise.sets} × ${exercise.reps}`
                              : "—"}
                          </span>
                        </div>
                      ))}

                      {details[workout.id]?.exercises.length === 0 && (
                        <p className="detail-message">
                          No exercises are listed for this workout.
                        </p>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        <footer className="page-footer">
          <span>ASCENDA / TRAIN WITH PURPOSE</span>

          <a
            href="https://wger.de/"
            target="_blank"
            rel="noopener noreferrer"
            className="wger-button"
          >
            WORKOUT DATA FROM WGER
            <span aria-hidden="true">↗</span>
          </a>
        </footer>
      </div>

      <style jsx>{`
        .workouts-page {
          min-height: 100vh;
          background: #111416;
          color: #f4f5f2;
          padding: 72px 24px 40px;
        }

        .page-container {
          width: 100%;
          max-width: 1120px;
          margin: 0 auto;
        }

        .page-navigation {
          margin-bottom: 30px;
        }

        .home-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 44px;
  padding: 0 18px;
  border: 1px solid #b4e477;
  border-radius: 8px;
  background: #b4e477;
  color: #172016;
  text-decoration: none;
  font-size: 13px;
  font-weight: 800;
  transition:
    background 160ms ease,
    border-color 160ms ease,
    transform 160ms ease,
    box-shadow 160ms ease;
}

.home-link:hover {
  background: #d0f59e;
  border-color: #d0f59e;
  color: #172016;
  transform: translateY(-2px);
  box-shadow: 0 5px 18px rgba(180, 228, 119, 0.18);
}

.home-link:focus-visible {
  outline: 3px solid #ffffff;
  outline-offset: 4px;
}

.home-link span:first-child {
  font-size: 18px;
  line-height: 1;
}

        .home-link:hover {
          color: #d0f59e;
          transform: translateX(-3px);
        }

        .home-link:focus-visible {
          outline: 2px solid #b4e477;
          outline-offset: 5px;
          border-radius: 3px;
        }

        .page-header {
          max-width: 720px;
          margin-bottom: 48px;
        }

        .eyebrow,
        .section-label {
          color: #a7b0a5;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 2px;
        }

        .eyebrow {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-bottom: 22px;
        }

        .status-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #b4e477;
          box-shadow: 0 0 12px #b4e47770;
        }

        .page-header h1 {
          margin: 0;
          font-size: clamp(38px, 6vw, 66px);
          line-height: 1.05;
          letter-spacing: -2.5px;
          font-weight: 800;
        }

        .page-header h1 span {
          color: #b4e477;
        }

        .page-header p {
          max-width: 560px;
          margin-top: 18px;
          color: #9da5a1;
          font-size: 15px;
          line-height: 1.8;
        }

        .filter-panel {
          padding: 28px;
          border: 1px solid #303a35;
          border-radius: 16px;
          background: #1b2220;
          margin-bottom: 52px;
        }

        .filter-heading,
        .results-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 16px;
          margin-bottom: 24px;
        }

        .filter-heading h2,
        .results-heading h2 {
          margin: 7px 0 0;
          font-size: 22px;
          letter-spacing: -0.5px;
        }

        .clear-button {
          border: 0;
          background: transparent;
          color: #b4e477;
          cursor: pointer;
          font-size: 13px;
          font-weight: 600;
        }

        .filter-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 16px;
        }

        .filter-field {
          display: flex;
          flex-direction: column;
          gap: 10px;
          min-width: 0;
        }

        .filter-field > span {
          color: #a7b0a5;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 1.5px;
        }

        .filter-field select {
          width: 100%;
          min-height: 48px;
          padding: 0 14px;
          border: 1px solid #3a4640;
          border-radius: 8px;
          background: #111715;
          color: #f4f5f2;
          font-size: 13px;
          outline: none;
        }

        .filter-field select:focus {
          border-color: #b4e477;
        }

        .results-section {
          min-height: 300px;
        }

        .results-heading {
          margin-bottom: 22px;
        }

        .result-count {
          padding: 9px 13px;
          border: 1px solid #3b493b;
          border-radius: 30px;
          color: #b4e477;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 1px;
          white-space: nowrap;
        }

        .workout-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 18px;
          align-items: start;
        }

        .workout-card {
          overflow: hidden;
          border: 1px solid #303a35;
          border-radius: 14px;
          background: #1b2220;
          transition:
            border-color 180ms ease,
            transform 180ms ease;
        }

        .workout-card:hover {
          border-color: #61774c;
          transform: translateY(-2px);
        }

        .card-top {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 18px 20px 0;
        }

        .card-number {
          color: #727e76;
          font-family: monospace;
          font-size: 12px;
        }

        .difficulty {
          padding: 6px 10px;
          border-radius: 20px;
          font-size: 10px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.8px;
        }

        .difficulty.beginner {
          background: #263a2b;
          color: #b4e477;
        }

        .difficulty.intermediate {
          background: #3b3424;
          color: #e7c77b;
        }

        .card-content {
          padding: 22px 20px 20px;
        }

        .program-name {
          color: #9ba79c;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 1.4px;
        }

        .card-content h3 {
          margin: 10px 0 16px;
          font-size: 22px;
          line-height: 1.25;
          letter-spacing: -0.5px;
        }

        .workout-meta {
          display: flex;
          flex-wrap: wrap;
          gap: 18px;
          color: #c0c8c1;
          font-size: 12px;
        }

        .muscle-tags {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
          margin-top: 20px;
        }

        .muscle-tags span {
          padding: 6px 9px;
          border: 1px solid #354139;
          border-radius: 5px;
          color: #aeb9ae;
          font-size: 10px;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }

        .exercise-button {
          display: flex;
          justify-content: space-between;
          align-items: center;
          width: 100%;
          padding: 15px 20px;
          border: 0;
          border-top: 1px solid #303a35;
          background: #202a25;
          color: #dce4d9;
          cursor: pointer;
          font-size: 12px;
          font-weight: 700;
          text-align: left;
          transition: background 160ms ease;
        }

        .exercise-button:hover,
        .exercise-button.active {
          background: #29362d;
          color: #b4e477;
        }

        .exercise-button span {
          font-size: 20px;
        }

        .exercise-panel {
          padding: 18px 20px;
          border-top: 1px solid #303a35;
          background: #151b18;
        }

        .exercise-panel-heading {
          display: flex;
          justify-content: space-between;
          gap: 10px;
          margin-bottom: 14px;
          color: #91a08f;
          font-size: 9px;
          font-weight: 700;
          letter-spacing: 1.2px;
        }

        .exercise-row {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 13px 0;
          border-top: 1px solid #2a332d;
        }

        .exercise-index {
          color: #82917f;
          font-family: monospace;
          font-size: 11px;
        }

        .exercise-info {
          display: flex;
          flex: 1;
          min-width: 0;
          flex-direction: column;
          gap: 5px;
        }

        .exercise-info strong {
          color: #f0f2ec;
          font-size: 12px;
        }

        .exercise-info span,
        .exercise-info small {
          color: #929e94;
          font-size: 10px;
          line-height: 1.5;
        }

        .sets-reps {
          color: #b4e477;
          font-family: monospace;
          font-size: 12px;
          white-space: nowrap;
        }

        .message,
        .empty-state {
          padding: 48px 20px;
          border: 1px solid #303a35;
          border-radius: 14px;
          background: #1b2220;
          text-align: center;
          color: #aab3ab;
        }

        .error-message {
          border-color: #704343;
          color: #f2a0a0;
        }

        .message p {
          margin-bottom: 0;
          font-size: 13px;
        }

        .loading-message {
          display: flex;
          justify-content: center;
          align-items: center;
          gap: 12px;
        }

        .spinner {
          width: 17px;
          height: 17px;
          border: 2px solid #465345;
          border-top-color: #b4e477;
          border-radius: 50%;
          animation: spin 0.8s linear infinite;
        }

        @keyframes spin {
          to {
            transform: rotate(360deg);
          }
        }

        .empty-icon {
          display: block;
          color: #b4e477;
          font-size: 36px;
        }

        .empty-state h3 {
          margin: 12px 0 8px;
          color: #f4f5f2;
        }

        .empty-state p {
          margin-bottom: 22px;
          font-size: 13px;
        }

        .primary-button {
          padding: 12px 18px;
          border: 0;
          border-radius: 7px;
          background: #b4e477;
          color: #172016;
          cursor: pointer;
          font-size: 12px;
          font-weight: 800;
        }

        .detail-message {
          color: #aab3ab;
          font-size: 12px;
        }

        .detail-error {
          color: #f2a0a0;
          font-size: 12px;
        }

        .detail-error button {
          margin-left: 12px;
          border: 0;
          background: transparent;
          color: #b4e477;
          cursor: pointer;
        }

        .page-footer {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          margin-top: 60px;
          padding-top: 20px;
          border-top: 1px solid #303a35;
          color: #78837b;
          font-family: monospace;
          font-size: 10px;
          letter-spacing: 1px;
        }

        .wger-button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          padding: 11px 16px;
          border: 1px solid #b4e477;
          border-radius: 6px;
          background: transparent;
          color: #b4e477;
          text-decoration: none;
          font-family: inherit;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 1px;
          cursor: pointer;
          transition:
            background 180ms ease,
            color 180ms ease,
            transform 180ms ease;
        }

        .wger-button:hover {
          background: #b4e477;
          color: #172016;
          transform: translateY(-2px);
        }

        .wger-button:focus-visible {
          outline: 2px solid #b4e477;
          outline-offset: 4px;
        }

        .wger-button span {
          font-size: 15px;
        }

        @media (max-width: 700px) {
          .workouts-page {
            padding: 42px 16px 28px;
          }

          .filter-panel {
            padding: 20px;
          }

          .filter-grid,
          .workout-grid {
            grid-template-columns: 1fr;
          }

          .page-header {
            margin-bottom: 32px;
          }

          .page-header h1 {
            letter-spacing: -1.5px;
          }

          .filter-heading h2,
          .results-heading h2 {
            font-size: 19px;
          }

          .page-footer {
            flex-direction: column;
            align-items: flex-start;
          }
        }
      `}</style>
    </main>
  );
}
