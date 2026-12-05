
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

export default function ProgramView({ program, days: templateDays }: Props) {
  const { user, loading: authLoading } = useAuth();

  const [programInstanceId, setProgramInstanceId] = useState<number | null>(null);
  const [instanceLoading, setInstanceLoading] = useState(true);
  const [instanceError, setInstanceError] = useState("");

  const [progress, setProgress] = useState<ProgState>({
    done: {},
    checked: {},
  });

  const [selected, setSelected] = useState(1);
  const [view, setView] = useState<View>("daily");
  const [weekFilter, setWeekFilter] = useState<number | "all">(1);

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
          "/adaptations/planned-prescriptions"
        );

        const match = result.find(
          (entry) =>
            entry.program_slug === program.slug &&
            entry.program_instance_id !== null
        );

        if (active) {
          setProgramInstanceId(match?.program_instance_id ?? null);
        }
      } catch (error) {
        if (active) {
          setInstanceError(
            error instanceof Error
              ? error.message
              : "Unable to load your program enrollment."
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

  useEffect(() => {
    if (!user || typeof window === "undefined") return;
    setProgress(readProgress(user.id, program.slug));
  }, [user, program.slug]);

  const {
    prescriptions,
    loading,
    error,
    refresh,
  } = useProgramPrescription(
    programInstanceId,
    authLoading || instanceLoading
  );

  const day = templateDays.find((item) => item.number === selected);
  const [minMinutes, maxMinutes] = minutesRange(templateDays);

  const currentPrescription = prescriptions.find(
    (item) =>
      item.program_week === day?.week &&
      item.program_day === day?.day
  );

  const listDays = templateDays.filter(
    (item) => weekFilter === "all" || item.week === weekFilter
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

  function isDone(dayNumber: number) {
    return Boolean(progress.done[dayNumber]);
  }

  if (authLoading || instanceLoading || loading) {
    return (
      <>
        <Navbar />
        <main className={styles.page}>
          <p className={styles.banner}>Loading your training program...</p>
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
          <button className={styles.btnPrimary} onClick={refresh}>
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
            <div className={styles.hero} aria-hidden="true">
              <span className={styles.heroCode}>{program.name}</span>
            </div>

            <dl className={styles.stats}>
              <div>
                <dt>Duration</dt>
                <dd>{templateDays.length} days</dd>
              </div>
              <div>
                <dt>Per day</dt>
                <dd>{minMinutes}-{maxMinutes} min</dd>
              </div>
            </dl>

            <p className={styles.equipLine}>
              <span className={styles.label}>Equipment</span>
              {program.equipment.join(" · ")}
            </p>

            <h2 className={styles.label}>Details</h2>
            <p className={styles.details}>{program.description}</p>

            <div className={styles.progressWrap}>
              <span className={styles.label}>Program progress</span>
              <p>
                {Object.keys(progress.done).length} training days completed
                out of 20
              </p>
            </div>
          </aside>

          <section className={styles.content}>
            <div className={styles.titleRow}>
              <h1 className={styles.h1}>
                {program.name}{" "}
                <span className={styles.accent}>{program.fullName}</span>
              </h1>

              <div className={styles.toggle}>
                <button
                  className={view === "daily" ? styles.toggleOn : ""}
                  onClick={() => setView("daily")}
                >
                  Daily
                </button>
                <button
                  className={view === "list" ? styles.toggleOn : ""}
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
                        {day.rest ? "Rest Day" : `Day ${day.number}'s Workout`}
                      </h2>
                      {!day.rest && (
                        <p className={styles.meta}>{day.title}</p>
                      )}
                      {isDone(day.number) && (
                        <p role="status">✓ Workout completed</p>
                      )}
                    </div>

                    {day.rest ? (
                      <div className={styles.restBox}>
                        <p>Recovery is part of the plan. Take time to rest and recover.</p>
                      </div>
                    ) : currentPrescription ? (
                      <>
                        <h3 className={styles.h2}>Prescribed Sets</h3>
                        {currentPrescription.sets.map((set) => (
                          <div key={set.id} className={styles.workoutCard}>
                            <p>Exercise ID: {set.exercise_id}</p>
                            <p>Set {set.set_number}</p>
                            {set.target_reps !== null && (
                              <p>Target reps: {set.target_reps}</p>
                            )}
                            {set.target_duration_seconds !== null && (
                              <p>Target duration: {set.target_duration_seconds} seconds</p>
                            )}
                            {set.target_weight_kg !== null && (
                              <p>Target weight: {set.target_weight_kg} kg</p>
                            )}
                            {set.is_optional && <p>Optional set</p>}
                          </div>
                        ))}
                        <Link
                          href={`/workouts/active?sessionId=${currentPrescription.workout_session_id}&prescriptionId=${currentPrescription.id}`}
                          className={styles.btnPrimary}
                        >
                          Start Workout →
                        </Link>
                      </>
                    ) : (
                      <p className={styles.banner}>
                        No saved prescription was found for this training day.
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
                      className={weekFilter === week ? styles.pillOn : styles.pill}
                      onClick={() => setWeekFilter(week)}
                    >
                      WEEK {week}
                    </button>
                  ))}
                  <button
                    className={weekFilter === "all" ? styles.pillOn : styles.pill}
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
                        entry.program_day === item.day
                    );

                    return (
                      <div key={item.number} className={styles.listCard}>
                        <h4>
                          {isDone(item.number) ? "✓ " : ""}
                          Day {item.number}
                        </h4>
                        <p className={styles.metaSmall}>Week {item.week}</p>

                        {item.rest ? (
                          <p>Rest Day</p>
                        ) : prescription ? (
                          <>
                            <p>{prescription.sets.length} prescribed sets</p>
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
