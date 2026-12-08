
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import Navbar from "../../components/Navbar";
import { api, useRequireAuth } from "../../lib/auth";
import {
  getMovementGroupProgress,
  getExerciseProgress,
  type MovementGroupProgress,
  type ExerciseTrend,
} from "../../lib/progressApi";
import {
  fmtDate,
  type Page,
  type RecordSummary,
} from "../../lib/records";
import s from "../screens.module.css";

type ExerciseSearchResult = {
  id: number;
  name: string;
};

function formatChange(change: number | null): string {
  if (change === null) return "—";
  return `${change > 0 ? "+" : ""}${change.toFixed(1)}%`;
}

function getTrend(change: number | null) {
  if (change === null) {
    return {
      label: "Insufficient data",
      color: "#9CA3AF",
      background: "rgba(156, 163, 175, 0.12)",
    };
  }

  if (change > 0) {
    return {
      label: "Improving",
      color: "#35D49A",
      background: "rgba(53, 212, 154, 0.12)",
    };
  }

  if (change < 0) {
    return {
      label: "Declining",
      color: "#FF6565",
      background: "rgba(255, 101, 101, 0.12)",
    };
  }

  return {
    label: "No change",
    color: "#9CA3AF",
    background: "rgba(156, 163, 175, 0.12)",
  };
}

function getConfidenceLabel(
  confidence: MovementGroupProgress["confidence"],
) {
  switch (confidence) {
    case "robust":
      return "Strong data";
    case "preliminary":
      return "Early trend";
    default:
      return "Limited data";
  }
}

function MovementGroupCard({
  group,
}: {
  group: MovementGroupProgress;
}) {
  const trend = getTrend(group.change_pct);

  const name = group.name.toLowerCase();

  const colors = name.includes("push")
    ? { accent: "#4CD6A0", bg: "rgba(76,214,160,0.12)" }
    : name.includes("pull")
      ? { accent: "#8B9DFF", bg: "rgba(139,157,255,0.12)" }
      : name.includes("leg")
        ? { accent: "#E9B46D", bg: "rgba(233,180,109,0.12)" }
        : name.includes("core")
          ? { accent: "#C99BEF", bg: "rgba(201,155,239,0.12)" }
          : { accent: "#8B9DFF", bg: "rgba(139,157,255,0.12)" };

  const isPositive = group.change_pct !== null && group.change_pct > 0;
  const isNegative = group.change_pct !== null && group.change_pct < 0;

  return (
    <article
      style={{
        background: colors.bg,
        border: `1px solid ${colors.accent}35`,
        borderRadius: "26px",
        padding: "24px",
        minWidth: 0,
        display: "flex",
        flexDirection: "column",
        gap: "14px",
        transition: "transform 0.2s ease, border-color 0.2s ease",
      }}
    >
      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
      }}>
        <span style={{
          color: colors.accent,
          fontSize: "13px",
          fontWeight: 800,
          letterSpacing: "1.5px",
          textTransform: "uppercase",
        }}>
          {group.name}
        </span>

        <span style={{
          color: colors.accent,
          fontSize: "22px",
        }}>
          {isPositive ? "↗" : isNegative ? "↘" : "•"}
        </span>
      </div>

      <div>
        <strong style={{
          fontSize: "36px",
          color: trend.color,
          fontWeight: 800,
          fontVariantNumeric: "tabular-nums",
        }}>
          {formatChange(group.change_pct)}
        </strong>

        <p style={{
          color: trend.color,
          fontSize: "12px",
          fontWeight: 700,
          margin: "5px 0 0",
        }}>
          {trend.label}
        </p>
      </div>

      <div style={{
        display: "flex",
        gap: "8px",
        flexWrap: "wrap",
      }}>
        <span style={{
          background: "#171A20",
          color: "#D1D5DB",
          borderRadius: "20px",
          padding: "7px 11px",
          fontSize: "11px",
        }}>
          {group.exercise_count} exercises
        </span>

        <span style={{
          background: "#171A20",
          color: "#D1D5DB",
          borderRadius: "20px",
          padding: "7px 11px",
          fontSize: "11px",
        }}>
          {group.observation_count} observations
        </span>
      </div>

      <span style={{
        color: "#A1A1AA",
        fontSize: "11px",
      }}>
        {getConfidenceLabel(group.confidence)}
      </span>

      {group.explanation && (
        <p style={{
          color: "#A1A1AA",
          fontSize: "12px",
          lineHeight: 1.5,
          margin: 0,
        }}>
          {group.explanation}
        </p>
      )}
    </article>
  );
}

function TrendChart({ trend }: { trend: ExerciseTrend }) {
  const points = trend.points;

  if (points.length === 0) {
    return <p style={{ color: "#9CA3AF" }}>No history points available.</p>;
  }

  const width = 700;
  const height = 260;
  const padding = { top: 20, right: 24, bottom: 48, left: 48 };

  const values = points.map((point) => point.actual);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const x = (index: number) =>
    padding.left +
    (points.length === 1
      ? (width - padding.left - padding.right) / 2
      : (index / (points.length - 1)) *
        (width - padding.left - padding.right));

  const y = (value: number) =>
    height -
    padding.bottom -
    ((value - min) / range) *
      (height - padding.top - padding.bottom);

  const line = points
    .map((point, index) => `${x(index)},${y(point.actual)}`)
    .join(" ");

  return (
    <div style={{ width: "100%", overflowX: "auto" }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Exercise performance history chart"
        style={{ width: "100%", minWidth: "320px", display: "block" }}
      >
        {[0, 0.5, 1].map((fraction) => {
          const gridY =
            padding.top +
            fraction * (height - padding.top - padding.bottom);

          return (
            <line
              key={fraction}
              x1={padding.left}
              x2={width - padding.right}
              y1={gridY}
              y2={gridY}
              stroke="#30343B"
              strokeDasharray="4 5"
            />
          );
        })}

        <polyline
          points={line}
          fill="none"
          stroke="#8FA5FF"
          strokeWidth="3"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {points.map((point, index) => (
          <g key={`${point.date}-${index}`}>
            <circle
              cx={x(index)}
              cy={y(point.actual)}
              r="5"
              fill="#8FA5FF"
              stroke="#171A20"
              strokeWidth="2"
            />
            <text
              x={x(index)}
              y={height - 18}
              fill="#9CA3AF"
              fontSize="11"
              textAnchor="middle"
            >
              {new Date(point.date).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
              })}
            </text>
          </g>
        ))}
      </svg>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          color: "#9CA3AF",
          fontSize: "12px",
          flexWrap: "wrap",
          gap: "8px",
        }}
      >
        <span>
          Metric: {trend.metric} · Set {trend.set_number}
        </span>
        <span>Observations: {trend.observation_count}</span>
      </div>
    </div>
  );
}

export default function TrainingHistoryPage() {
  useRequireAuth();

  const [records, setRecords] = useState<RecordSummary[] | null>(null);
  const [movementGroups, setMovementGroups] = useState<
    MovementGroupProgress[] | null
  >(null);

  const [historyError, setHistoryError] = useState("");
  const [progressError, setProgressError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(true);
  const [progressLoading, setProgressLoading] = useState(true);

  const [exerciseQuery, setExerciseQuery] = useState("");
  const [exerciseResults, setExerciseResults] = useState<
    ExerciseSearchResult[]
  >([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");

  const [selectedExercise, setSelectedExercise] =
    useState<ExerciseSearchResult | null>(null);
  const [exerciseTrends, setExerciseTrends] = useState<ExerciseTrend[]>([]);
  const [selectedTrendIndex, setSelectedTrendIndex] = useState(0);
  const [trendLoading, setTrendLoading] = useState(false);
  const [trendError, setTrendError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadHistory() {
      try {
        const response = await api<Page<RecordSummary>>(
          "/workout-records?limit=100",
        );

        if (active) {
          setRecords(response.items ?? []);
          setHistoryError("");
        }
      } catch (error) {
        if (active) {
          setHistoryError(
            error instanceof Error
              ? error.message
              : "Unable to load workout history.",
          );
        }
      } finally {
        if (active) setHistoryLoading(false);
      }
    }

    async function loadMovementProgress() {
      try {
        const result = await getMovementGroupProgress();

        if (active) {
          setMovementGroups(result);
          setProgressError("");
        }
      } catch (error) {
        if (active) {
          setProgressError(
            error instanceof Error
              ? error.message
              : "Unable to load movement-group progress.",
          );
        }
      } finally {
        if (active) setProgressLoading(false);
      }
    }

    loadHistory();
    loadMovementProgress();

    return () => {
      active = false;
    };
  }, []);

  async function searchExercises(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const query = exerciseQuery.trim();
    if (!query) return;

    setSearchLoading(true);
    setSearchError("");
    setExerciseResults([]);
    setSelectedExercise(null);
    setExerciseTrends([]);
    setTrendError("");

    try {
      const response = await api<{ items: ExerciseSearchResult[] }>(
        `/exercises?q=${encodeURIComponent(query)}&limit=50`,
      );

      setExerciseResults(response.items ?? []);

      if (!response.items?.length) {
        setSearchError("No matching exercises found.");
      }
    } catch (error) {
      setSearchError(
        error instanceof Error
          ? error.message
          : "Unable to search exercises.",
      );
    } finally {
      setSearchLoading(false);
    }
  }

  async function selectExercise(exercise: ExerciseSearchResult) {
    setSelectedExercise(exercise);
    setExerciseTrends([]);
    setSelectedTrendIndex(0);
    setTrendError("");
    setTrendLoading(true);

    try {
      const response = await getExerciseProgress(exercise.id, "training");
      setExerciseTrends(response.trends ?? []);

      if (!response.trends?.length) {
        setTrendError(
          "No training trends are available for this exercise yet. Complete at least three comparable observations.",
        );
      }
    } catch (error) {
      setTrendError(
        error instanceof Error
          ? error.message
          : "Unable to load exercise progress.",
      );
    } finally {
      setTrendLoading(false);
    }
  }

  const sortedRecords = [...(records ?? [])].sort(
    (a, b) =>
      new Date(b.performed_at).getTime() -
      new Date(a.performed_at).getTime(),
  );

  const selectedTrend = exerciseTrends[selectedTrendIndex];

  return (
    <main className={s.page}>
      <Navbar />

      <div className={s.wrap}>
        <p className={s.kicker}>YOUR TRAINING PERFORMANCE</p>

        <h1 className={s.h1}>
          Progress <span>dashboard.</span>
        </h1>

        <p style={{ color: "#9CA3AF", marginBottom: "28px" }}>
          Track how your performance changes across movement groups and
          individual exercises.
        </p>

        <section style={{ marginBottom: "42px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "12px",
              marginBottom: "20px",
            }}
          >
            <h2 style={{ color: "#F4F4F5", fontSize: "21px", margin: 0 }}>
              Movement groups
            </h2>

            <span style={{ color: "#9CA3AF", fontSize: "12px" }}>
              Adaptive Engine data
            </span>
          </div>

          {progressLoading && (
            <p className={s.muted}>Loading movement progress...</p>
          )}

          {progressError && <p className={s.error}>{progressError}</p>}

          {!progressLoading &&
            !progressError &&
            movementGroups?.length === 0 && (
              <p className={s.muted}>
                No movement-group progress available yet. Complete some
                workouts to start building your progress history.
              </p>
            )}

          {!progressLoading &&
            movementGroups &&
            movementGroups.length > 0 && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: "18px",
                }}
              >
                {movementGroups.map((group) => (
                  <MovementGroupCard key={group.id} group={group} />
                ))}
              </div>
            )}
        </section>

        <section
          style={{
            marginBottom: "42px",
            padding: "24px",
            background: "#171A20",
            border: "1px solid #292E37",
            borderRadius: "20px",
          }}
        >
          <h2
            style={{
              color: "#F4F4F5",
              fontSize: "21px",
              margin: "0 0 8px",
            }}
          >
            Exercise progress
          </h2>

          <p
            style={{
              color: "#9CA3AF",
              fontSize: "13px",
              marginBottom: "20px",
            }}
          >
            Search for an exercise to view its actual recorded performance
            history.
          </p>

          <form
            onSubmit={searchExercises}
            style={{
              display: "flex",
              gap: "10px",
              flexWrap: "wrap",
              marginBottom: "16px",
            }}
          >
            <input
              value={exerciseQuery}
              onChange={(event) => setExerciseQuery(event.target.value)}
              placeholder="Search exercises..."
              aria-label="Search exercises"
              style={{
                flex: "1 1 220px",
                minWidth: 0,
                padding: "12px 14px",
                borderRadius: "10px",
                border: "1px solid #3A414D",
                background: "#101318",
                color: "#F4F4F5",
              }}
            />

            <button
              type="submit"
              disabled={searchLoading || !exerciseQuery.trim()}
              style={{
                padding: "12px 20px",
                borderRadius: "10px",
                border: "none",
                background: "#8FA5FF",
                color: "#101318",
                fontWeight: 700,
                cursor: "pointer",
                opacity: searchLoading ? 0.6 : 1,
              }}
            >
              {searchLoading ? "Searching..." : "Search"}
            </button>
          </form>

          {searchError && (
            <p style={{ color: "#FF8585", fontSize: "13px" }}>
              {searchError}
            </p>
          )}

          {exerciseResults.length > 0 && (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "8px",
                marginBottom: "20px",
              }}
            >
              {exerciseResults.map((exercise) => (
                <button
                  type="button"
                  key={exercise.id}
                  onClick={() => selectExercise(exercise)}
                  style={{
                    border: "1px solid",
                    borderColor:
                      selectedExercise?.id === exercise.id
                        ? "#8FA5FF"
                        : "#3A414D",
                    background:
                      selectedExercise?.id === exercise.id
                        ? "rgba(143,165,255,0.14)"
                        : "#20242C",
                    color: "#F4F4F5",
                    borderRadius: "9px",
                    padding: "9px 12px",
                    cursor: "pointer",
                  }}
                >
                  {exercise.name}
                </button>
              ))}
            </div>
          )}

          {selectedExercise && (
            <div
              style={{
                borderTop: "1px solid #30343B",
                paddingTop: "20px",
              }}
            >
              <h3
                style={{
                  color: "#F4F4F5",
                  fontSize: "17px",
                  margin: "0 0 14px",
                }}
              >
                {selectedExercise.name}
              </h3>

              {trendLoading && (
                <p style={{ color: "#9CA3AF" }}>
                  Loading exercise trends...
                </p>
              )}

              {trendError && (
                <p style={{ color: "#9CA3AF", fontSize: "13px" }}>
                  {trendError}
                </p>
              )}

              {!trendLoading && selectedTrend && (
                <>
                  {exerciseTrends.length > 1 && (
                    <div style={{ marginBottom: "16px" }}>
                      <label
                        htmlFor="trend-series"
                        style={{
                          display: "block",
                          color: "#9CA3AF",
                          fontSize: "12px",
                          marginBottom: "7px",
                        }}
                      >
                        Performance series
                      </label>

                      <select
                        id="trend-series"
                        value={selectedTrendIndex}
                        onChange={(event) =>
                          setSelectedTrendIndex(Number(event.target.value))
                        }
                        style={{
                          padding: "10px",
                          borderRadius: "8px",
                          background: "#101318",
                          color: "#F4F4F5",
                          border: "1px solid #3A414D",
                        }}
                      >
                        {exerciseTrends.map((trend, index) => (
                          <option key={index} value={index}>
                            Set {trend.set_number} · {trend.metric} ·{" "}
                            {trend.load_basis}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div
                    style={{
                      display: "flex",
                      gap: "18px",
                      flexWrap: "wrap",
                      marginBottom: "18px",
                    }}
                  >
                    <div>
                      <span
                        style={{
                          display: "block",
                          color: "#9CA3AF",
                          fontSize: "11px",
                        }}
                      >
                        CHANGE
                      </span>
                      <strong
                        style={{
                          color: getTrend(selectedTrend.change_pct).color,
                          fontSize: "24px",
                        }}
                      >
                        {formatChange(selectedTrend.change_pct)}
                      </strong>
                    </div>

                    <div>
                      <span
                        style={{
                          display: "block",
                          color: "#9CA3AF",
                          fontSize: "11px",
                        }}
                      >
                        CONFIDENCE
                      </span>
                      <strong style={{ color: "#F4F4F5" }}>
                        {getConfidenceLabel(selectedTrend.confidence)}
                      </strong>
                    </div>

                    <div>
                      <span
                        style={{
                          display: "block",
                          color: "#9CA3AF",
                          fontSize: "11px",
                        }}
                      >
                        OBSERVATIONS
                      </span>
                      <strong style={{ color: "#F4F4F5" }}>
                        {selectedTrend.observation_count}
                      </strong>
                    </div>
                  </div>

                  <TrendChart trend={selectedTrend} />

                  <p
                    style={{
                      color: "#777F8D",
                      fontSize: "11px",
                      marginTop: "14px",
                    }}
                  >
                    Training observations only. Each point represents
                    recorded performance for this comparable set series.
                  </p>
                </>
              )}
            </div>
          )}
        </section>

        <section>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "12px",
              marginBottom: "18px",
            }}
          >
            <h2 style={{ color: "#F4F4F5", fontSize: "21px", margin: 0 }}>
              Recent workouts
            </h2>

            <Link
              href="/progress"
              className={`${s.btn} ${s.btnGhost}`}
              style={{ padding: "12px 18px" }}
            >
              View full progress ↗
            </Link>
          </div>

          {historyLoading && (
            <p className={s.muted}>Loading workout history...</p>
          )}

          {historyError && <p className={s.error}>{historyError}</p>}

          {!historyLoading && records && sortedRecords.length === 0 && (
            <p className={s.muted}>
              No workouts yet.{" "}
              <Link href="/programs" style={{ color: "#9fb0ff" }}>
                Start one from Programs
              </Link>
              .
            </p>
          )}

          <div className={s.list}>
            {sortedRecords.map((record, index) => {
              const total = record.entry_count;

              return (
                <div className={s.row} key={record.id}>
                  <span className={s.rowIdx}>
                    {String(index + 1).padStart(2, "0")}
                  </span>

                  <span className={s.rowTitle}>
                    <strong>{record.session_name || "Workout"}</strong>

                    <small>
                      {fmtDate(record.performed_at)}
                      {total ? ` · ${total} ENTRIES` : ""}
                      {(record.duration_minutes ?? record.available_minutes)
                        ? ` · ${
                            record.duration_minutes ??
                            record.available_minutes
                          } MIN`
                        : ""}
                    </small>
                  </span>

                  <span className={s.tag}>LOGGED</span>
                  <span />
                </div>
              );
            })}
          </div>
        </section>

        <div className={s.actions}>
          <Link href="/programs" className={s.btn}>
            Browse programs ↗
          </Link>
        </div>
      </div>
    </main>
  );
}
