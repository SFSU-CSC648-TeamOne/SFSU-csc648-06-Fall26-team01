
"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import styles from "../programs.module.css";
import Navbar from "../../../components/Navbar";
import { api, useAuth } from "../../../lib/auth";
import {
  readProgress,
  writeLast,
  type ProgState,
} from "../../../lib/programProgress";
import {
  type Program,
  type ScheduledDay,
  minutesRange,
} from "../programsData";
import { useProgramPrescription } from "../useProgramPrescription";

type Props = {
  program: Program;
  days: ScheduledDay[];
};

type View = "daily" | "list";

type PlannedPrescriptionLookup = {
  program_instance_id: number | null;
  program_slug: string;
};

type ProgramCompletionResponse = unknown;

/**
 * Convert backend completion data into the global day numbers
 * used by the frontend.
 *
 * Handles:
 * - completed_days: [1, 2, ...]
 * - completed_days: [{ week: 1, day: 1 }, ...]
 * - records containing program_week and program_day
 * - nested completion records
 */
function getCompletedDayNumbers(
  response: ProgramCompletionResponse,
  templateDays: ScheduledDay[],
): Set<number> {
  const completed = new Set<number>();

  const dayByWeekAndDay = new Map(
    templateDays.map((day) => [
      `${day.week}:${day.day}`,
      day.number,
    ]),
  );

  function addRecord(
    value: unknown,
    explicitlyCompleted = false,
  ) {
    if (typeof value === "number" && Number.isInteger(value)) {
      const match = templateDays.find(
        (day) => day.number === value,
      );

      if (match) completed.add(match.number);
      return;
    }

    if (!value || typeof value !== "object") return;

    const record = value as Record<string, unknown>;

    const week = Number(
      record.program_week ??
      record.week ??
      record.week_number,
    );

    const dayInWeek = Number(
      record.program_day ??
      record.day_in_week ??
      record.day_of_week,
    );

    const globalDay = Number(
      record.day_number ??
      record.training_day ??
      record.number,
    );

    const status = String(record.status ?? "").toLowerCase();

    const isCompleted =
      explicitlyCompleted ||
      record.completed === true ||
      record.is_completed === true ||
      record.is_complete === true ||
      record.done === true ||
      ["completed", "complete", "done"].includes(status);

    if (isCompleted) {
      if (
        Number.isInteger(week) &&
        Number.isInteger(dayInWeek)
      ) {
        const number = dayByWeekAndDay.get(
          `${week}:${dayInWeek}`,
        );

        if (number !== undefined) {
          completed.add(number);
        }
      } else if (Number.isInteger(globalDay)) {
        const match = templateDays.find(
          (day) => day.number === globalDay,
        );

        if (match) completed.add(match.number);
      }
    }

    for (const [key, child] of Object.entries(record)) {
      if (Array.isArray(child)) {
        const keyMeansCompleted =
          /completed|complete|done/i.test(key);

        child.forEach((item) =>
          addRecord(item, keyMeansCompleted),
        );
      } else if (child && typeof child === "object") {
        addRecord(child, explicitlyCompleted);
      }
    }
  }

  if (Array.isArray(response)) {
    response.forEach((item) => addRecord(item, true));
  } else {
    addRecord(response);
  }

  return completed;
}

export default function ProgramView({
  program,
  days: templateDays,
}: Props) {
  const { user, loading: authLoading } = useAuth();

  const [programInstanceId, setProgramInstanceId] =
    useState<number | null>(null);

  const [instanceLoading, setInstanceLoading] =
    useState(true);

  const [instanceError, setInstanceError] = useState("");

  const [serverCompletedDays, setServerCompletedDays] =
    useState<Set<number>>(() => new Set());

  const [completionLoading, setCompletionLoading] =
    useState(true);

  const [completionError, setCompletionError] = useState("");

  const [progress, setProgress] = useState<ProgState>({
    done: {},
    checked: {},
  });

  const [selected, setSelected] = useState(1);
  const [view, setView] = useState<View>("daily");
  const [weekFilter, setWeekFilter] =
    useState<number | "all">(1);

  // Find the user's program enrollment.
  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      setProgramInstanceId(null);
      setInstanceLoading(false);
      return;
    }

    let active = true;

    async function loadEnrollment() {
      setInstanceLoading(true);
      setInstanceError("");

      try {
        const result = await api<PlannedPrescriptionLookup[]>(
          "/adaptations/planned-prescriptions",
        );

        const match = result.find(
          (entry) =>
            entry.program_slug === program.slug &&
            entry.program_instance_id !== null,
        );

        if (active) {
          setProgramInstanceId(
            match?.program_instance_id ?? null,
          );
        }
      } catch (error) {
        if (active) {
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

    void loadEnrollment();

    return () => {
      active = false;
    };
  }, [program.slug, user, authLoading]);

  // Load browser-stored progress as a fallback.
  useEffect(() => {
    if (!user || typeof window === "undefined") return;

    setProgress(readProgress(user.id, program.slug));
  }, [user, program.slug]);

  // Load completed days from the backend.
  useEffect(() => {
    if (authLoading || instanceLoading) return;

    if (!programInstanceId) {
      setServerCompletedDays(new Set());
      setCompletionLoading(false);
      setCompletionError("");
      return;
    }

    let active = true;

    setCompletionLoading(true);
    setCompletionError("");

    async function loadCompletion() {
      try {
        const result = await api<ProgramCompletionResponse>(
          `/program-completion?program_instance_id=${programInstanceId}`,
        );

        if (active) {
          setServerCompletedDays(
            getCompletedDayNumbers(result, templateDays),
          );
        }
      } catch (error) {
        if (active) {
          setCompletionError(
            error instanceof Error
              ? error.message
              : "Unable to load program completion.",
          );

          setServerCompletedDays(new Set());
        }
      } finally {
        if (active) {
          setCompletionLoading(false);
        }
      }
    }

    void loadCompletion();

    return () => {
      active = false;
    };
  }, [
    programInstanceId,
    authLoading,
    instanceLoading,
    templateDays,
  ]);

  // Load the user's prescriptions.
  const {
    prescriptions,
    loading,
    error,
    refresh,
  } = useProgramPrescription(
    programInstanceId,
    authLoading || instanceLoading,
  );

  const day = templateDays.find(
    (item) => item.number === selected,
  );

  const [minMinutes, maxMinutes] =
    minutesRange(templateDays);

  const currentPrescription = prescriptions.find(
    (item) =>
      item.program_week === day?.week &&
      item.program_day === day?.day,
  );

  const listDays = templateDays.filter(
    (item) =>
      weekFilter === "all" ||
      item.week === weekFilter,
  );

  function rememberDay(dayNumber: number) {
    if (!user) return;

    writeLast(user.id, {
      slug: program.slug,
      day: dayNumber,
      view,
      week: weekFilter,
    });
  }

  // Backend completion takes priority over local progress.
  function isDone(dayNumber: number) {
    return (
      serverCompletedDays.has(dayNumber) ||
      Boolean(progress.done[dayNumber])
    );
  }

  const completedDayCount = templateDays.filter(
    (item) => !item.rest && isDone(item.number),
  ).length;

  const totalTrainingDays = templateDays.filter(
    (item) => !item.rest,
  ).length;

  if (
    authLoading ||
    instanceLoading ||
    loading ||
    completionLoading
  ) {
    return (
      <>
        <Navbar />
        <main className={styles.page}>
          <p className={styles.banner}>
            Loading your training program...
          </p>
        </main>
      </>
    );
  }

  if (instanceError || error) {
    return (
      <>
        <Navbar />
        <main className={styles.page}>
          <p className={styles.banner} role="alert">
            {instanceError || error}
          </p>

          <button
            className={styles.btnPrimary}
            onClick={refresh}
          >
            Try Again
          </button>
        </main>
      </>
    );
  }

  return (
    <>
      <Navbar />

      <main className={styles.page}>
        <Link href="/programs" className={styles.back}>
          ← All programs
        </Link>

        <div className={styles.layout}>
          <aside className={styles.info}>
            <div
              className={styles.hero}
              aria-hidden="true"
            >
              <span className={styles.heroCode}>
                {program.name}
              </span>
            </div>

            <dl className={styles.stats}>
              <div>
                <dt>Duration</dt>
                <dd>{templateDays.length} days</dd>
              </div>

              <div>
                <dt>Per day</dt>
                <dd>
                  {minMinutes}-{maxMinutes} min
                </dd>
              </div>
            </dl>

            <p className={styles.equipLine}>
              <span className={styles.label}>
                Equipment
              </span>
              {program.equipment.join(" · ")}
            </p>

            <h2 className={styles.label}>Details</h2>

            <p className={styles.details}>
              {program.description}
            </p>

            <div className={styles.progressWrap}>
              <span className={styles.label}>
                Program progress
              </span>

              <p>
                {completedDayCount} training days completed
                out of {totalTrainingDays}
              </p>
            </div>
          </aside>

          <section className={styles.content}>
            {completionError && (
              <p
                className={styles.banner}
                role="status"
              >
                Completion status could not be refreshed.
                Showing saved local progress.
              </p>
            )}

            <div className={styles.titleRow}>
              <h1 className={styles.h1}>
                {program.name}{" "}
                <span className={styles.accent}>
                  {program.fullName}
                </span>
              </h1>

              <div className={styles.toggle}>
                <button
                  className={
                    view === "daily"
                      ? styles.toggleOn
                      : ""
                  }
                  onClick={() => setView("daily")}
                >
                  Daily
                </button>

                <button
                  className={
                    view === "list"
                      ? styles.toggleOn
                      : ""
                  }
                  onClick={() => setView("list")}
                >
                  List
                </button>
              </div>
            </div>

            {view === "daily" ? (
              <>
                <div className={styles.strip}>
                  {templateDays.map((item) => (
                    <button
                      key={item.number}
                      className={
                        item.number === selected
                          ? styles.dayTabOn
                          : styles.dayTab
                      }
                      onClick={() => {
                        setSelected(item.number);
                        rememberDay(item.number);
                      }}
                    >
                      {isDone(item.number) ? "✓ " : ""}
                      Day {item.number}
                    </button>
                  ))}
                </div>

                {day && (
                  <div className={styles.dayCard}>
                    <div className={styles.dayHead}>
                      <p className={styles.kicker}>
                        Week {day.week} · Day {day.number}
                      </p>

                      <h2 className={styles.h2}>
                        {day.rest
                          ? "Rest Day"
                          : `Day ${day.number}'s Workout`}
                      </h2>

                      {!day.rest && (
                        <p className={styles.meta}>
                          {day.title}
                        </p>
                      )}

                      {isDone(day.number) && (
                        <p role="status">
                          ✓ Workout completed
                        </p>
                      )}
                    </div>

                    {day.rest ? (
                      <div className={styles.restBox}>
                        <p>
                          Recovery is part of the plan.
                          Take time to rest and recover.
                        </p>
                      </div>
                    ) : currentPrescription ? (
                      <>
                        <h3 className={styles.h2}>
                          Prescribed Sets
                        </h3>

                        {currentPrescription.sets.map(
                          (set) => (
                            <div
                              key={set.id}
                              className={styles.workoutCard}
                            >
                              <p>
                                Exercise ID: {set.exercise_id}
                              </p>

                              <p>
                                Set {set.set_number}
                              </p>

                              {set.target_reps !== null && (
                                <p>
                                  Target reps: {set.target_reps}
                                </p>
                              )}

                              {set.target_duration_seconds !==
                                null && (
                                <p>
                                  Target duration:{" "}
                                  {set.target_duration_seconds}{" "}
                                  seconds
                                </p>
                              )}

                              {set.target_weight_kg !== null && (
                                <p>
                                  Target weight:{" "}
                                  {set.target_weight_kg} kg
                                </p>
                              )}

                              {set.is_optional && (
                                <p>Optional set</p>
                              )}
                            </div>
                          ),
                        )}

                        <Link
                          href={`/workouts/active?sessionId=${currentPrescription.workout_session_id}&prescriptionId=${currentPrescription.id}`}
                          className={styles.btnPrimary}
                        >
                          Start Workout →
                        </Link>
                      </>
                    ) : (
                      <p className={styles.banner}>
                        No saved prescription was found for
                        this training day.
                      </p>
                    )}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className={styles.pills}>
                  {[1, 2, 3, 4].map((week) => (
                    <button
                      key={week}
                      className={
                        weekFilter === week
                          ? styles.pillOn
                          : styles.pill
                      }
                      onClick={() => setWeekFilter(week)}
                    >
                      WEEK {week}
                    </button>
                  ))}

                  <button
                    className={
                      weekFilter === "all"
                        ? styles.pillOn
                        : styles.pill
                    }
                    onClick={() => setWeekFilter("all")}
                  >
                    VIEW ALL
                  </button>
                </div>

                <div className={styles.listGrid}>
                  {listDays.map((item) => {
                    const prescription = prescriptions.find(
                      (entry) =>
                        entry.program_week === item.week &&
                        entry.program_day === item.day,
                    );

                    return (
                      <div
                        key={item.number}
                        className={styles.listCard}
                      >
                        <h4>
                          {isDone(item.number) ? "✓ " : ""}
                          Day {item.number}
                        </h4>

                        <p className={styles.metaSmall}>
                          Week {item.week}
                        </p>

                        {item.rest ? (
                          <p>Rest Day</p>
                        ) : prescription ? (
                          <>
                            <p>
                              {prescription.sets.length}{" "}
                              prescribed sets
                            </p>

                            <Link
                              href={`/workouts/active?sessionId=${prescription.workout_session_id}&prescriptionId=${prescription.id}`}
                              className={styles.btnPrimary}
                            >
                              Start Workout →
                            </Link>
                          </>
                        ) : (
                          <p>Prescription unavailable</p>
                        )}

                        {!item.rest && (
                          <button
                            className={styles.linkBtn}
                            onClick={() => {
                              setSelected(item.number);
                              setView("daily");
                              rememberDay(item.number);
                            }}
                          >
                            View Day
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
