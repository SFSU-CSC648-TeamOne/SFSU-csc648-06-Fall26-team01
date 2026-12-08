"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import styles from "../programs.module.css";
import Navbar from "../../../components/Navbar";
import AdaptationRecommendations from "../../../components/AdaptationRecommendations";
import cardStyles from "../exerciseCards.module.css";
import { useAuth } from "../../../lib/auth";
import { type DayWithPrescription, type PlannedSet, loggedExerciseKeys } from "../prescription";
import {
  readLast,
  writeLast,
} from "../../../lib/programProgress";
import {
  type Program,
  type ScheduledDay,
  WEEKS,
  minutesRange,
} from "../programsData";
import { useProgramPrescription } from "../useProgramPrescription";

type Props = { program: Program; days: ScheduledDay[] };
type View = "daily" | "list";


export default function ProgramView({ program, days: templateDays }: Props) {
  const { user, loading: authLoading } = useAuth();
  const {
    days,
    schedule,
    baseline,
    loading: baselineLoading,
    error: baselineError,
    programInstanceId,
    completedPrescriptionIds,
    completionError,
    refreshError,
    refresh,
  } = useProgramPrescription(
    program,
    templateDays,
    user?.id ?? null,
    authLoading,
  );

  const uid = user?.id ?? "guest"; // progress is stored per user, so two people on one browser do not mix
  const [view, setView] = useState<View>("daily");
  const [selected, setSelected] = useState(1);
  const [weekFilter, setWeekFilter] = useState<number | "all">(1);
  const [showMore, setShowMore] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const stripRef = useRef<HTMLDivElement>(null);

  // Load this user's progress and restore the day/view they were on last time in this program.
  useEffect(() => {
    if (authLoading) return;
    const last = readLast(uid);
    if (last && last.slug === program.slug) {
      setSelected(Math.min(Math.max(1, last.day), days.length));
      setView(last.view);
      setWeekFilter(last.week);
    }
    setLoaded(true);
  }, [authLoading, uid, program.slug, days.length]);

  useEffect(() => {
    if (!loaded) return;
  }, [loaded, uid, program.slug]);

  // Remember the program tab the user is on, for "Continue where you left off".
  useEffect(() => {
    if (!loaded) return;
    writeLast(uid, {
      slug: program.slug,
      day: selected,
      view,
      week: weekFilter,
    });
  }, [selected, view, weekFilter, loaded, uid, program.slug]);

  const day = days[selected - 1];
  const [minMin, maxMin] = useMemo(() => minutesRange(days), [days]);

  const loggedKeys = useMemo(
    () => loggedExerciseKeys(day, schedule),
    [day, schedule],
  );

  const completedIds = new Set(completedPrescriptionIds);
  const isDayComplete = (day: DayWithPrescription) =>
    !day.rest &&
    day.prescription !== undefined &&
    completedIds.has(day.prescription.id);

  const completedCount = days.filter(isDayComplete).length;
  const totalWorkouts = days.filter(
    (day) => !day.rest && day.prescription !== undefined,
  ).length;
  const isEnrollmentFinished =
    schedule.length > 0 &&
    schedule.every(
      ({ status }) => status === "completed" || status === "skipped",
    );

  const core = day.exercises.filter((e) => e.role === "core");
  const optional = day.exercises.filter((e) => e.role === "accessory");
  const exerciseNames: Record<number, string> = {};

    for (const exercise of day.exercises) {
      for (const set of exercise.plannedSets ?? []) {
        exerciseNames[set.exercise_id] = exercise.exercise.name;
      }
    }

  function renderExerciseTimeline(
    renderRecommendations?: (
      prescriptionSetIds: readonly number[]
    ) => ReactNode
  ) {
    return (
      <ol className={styles.timeline}>
        {core.map((e) => (
          <TimelineItem
            key={e.key}
            e={e}
            slug={program.slug}
            enrolled={!!programInstanceId}
            checked={loggedKeys.has(e.key)}
            recommendations={renderRecommendations?.(
              (e.plannedSets ?? []).map((set) => set.id)
            )}
          />
        ))}

        {isDayComplete(day) && (
          <li className={styles.pillRow}>
            <span className={styles.pillDone}>
              Workout Complete
            </span>
          </li>
        )}

        {optional.length > 0 && (
          <li className={styles.pillRow}>
            <span className={styles.pillOpt}>
              Optional
            </span>
          </li>
        )}

        {optional.map((e) => (
          <TimelineItem
            key={e.key}
            e={e}
            slug={program.slug}
            enrolled={!!programInstanceId}
            checked={loggedKeys.has(e.key)}
            recommendations={renderRecommendations?.(
              (e.plannedSets ?? []).map((set) => set.id)
            )}
          />
        ))}
      </ol>
    );
  }


  function scrollStrip(dir: 1 | -1) {
    stripRef.current?.scrollBy({ left: dir * 280, behavior: "smooth" });
  }

  function openDay(n: number) {
    setSelected(n);
    setView("daily");
    if (typeof window !== "undefined")
      window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const listDays = days.filter(
    (d) => weekFilter === "all" || d.week === weekFilter,
  );
  const weeks = weekFilter === "all" ? [1, 2, 3, 4] : [weekFilter];

  if (authLoading || baselineLoading) {
    return (
      <>
        <Navbar />
        <main className={styles.page}>
          <p className={styles.banner}>Loading your training prescription...</p>
        </main>
      </>
    );
  }
 /** if the user is logged in and there's a baseline error,
  * the user must be logged in to see their assessment and 
  * targets. Display an error message.
  * if the user is logged in and there's no baseline, prompt the 
  * user to complete their initial assessment before beginning 
  * training. 
  */
  if (user && baselineError) {
    return (
      <>
        <Navbar />
        <main className={styles.page}>
          <p className={styles.banner} role="alert">
            {baselineError}
          </p>
          <button type="button" className={styles.btnPrimary} onClick={refresh}>
            Retry
          </button>
        </main>
      </>
    );
  }

  if (user && programInstanceId === null) {
    return (
      <>
        <Navbar />
        <main className={styles.page}>
          <p className={styles.kicker}>No active training plan</p>

          <h1 className={styles.h1}>Set up your training plan</h1>
          <p className={styles.lead}>
            Complete your {program.fullName} assessment to generate your plan.
          </p>
          <Link
            href={`/assessment/${program.slug}`}
            className={styles.btnPrimary}
          > {baseline ? "Retake assessment" : "Take initial assessment"} →
          </Link>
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
          {/* Left info card */}
          <aside className={styles.info}>
            <div className={styles.hero} aria-hidden="true">
              <span className={styles.heroCode}>{program.name}</span>
            </div>
            <dl className={styles.stats}>
              <div>
                <dt>Duration</dt>
                <dd>{WEEKS * 5} days</dd>
              </div>
              <div>
                <dt>Per day</dt>
                <dd>
                  {minMin}-{maxMin} min
                </dd>
              </div>
            </dl>
            <p className={styles.equipLine}>
              <span className={styles.label}>Equipment</span>
              {program.equipment.join(" · ")}
            </p>
            <h2 className={styles.label}>Details</h2>
            <p className={styles.details}>
              {showMore
                ? program.description
                : program.description.slice(0, 90) + "..."}{" "}
              <button
                className={styles.linkBtn}
                onClick={() => setShowMore((s) => !s)}
              >
                {showMore ? "Show less" : "Read more"}
              </button>
            </p>

            {(programInstanceId === null || isEnrollmentFinished) && (
              <div style={{ margin: "20px 0" }}>
                <Link href={`/assessment/${program.slug}`} className={styles.back}>
                  {isEnrollmentFinished ? "Start another run" : "Take initial assessment"} →
                </Link>
              </div>
            )}
            
            {completionError && (
              <div role="alert">
                <p className={styles.banner}>{completionError}</p>
                <button type="button" className={styles.btnPrimary} onClick={refresh}>
                  Retry progress
                </button>
              </div>
            )}
            {totalWorkouts > 0 && !completionError && (
            <div className={styles.progressWrap}>
              <div className={styles.progressTop}>
                <span className={styles.label}>Progress</span>
                <span>
                  {completedCount}/{totalWorkouts} days
                </span>
              </div>
              <div className={styles.bar}>
                <div
                  className={styles.barFill}
                  style={{ width: `${(completedCount / totalWorkouts) * 100}%` }}
                />
              </div>
            </div>
            )}

            {isEnrollmentFinished && (
              <Link
                href={`/programs/${program.slug}/summary`}
                className={styles.btnPrimary}
                style={{ display: "inline-block", marginTop: 16 }}
              >
                View Program Summary →
              </Link>
            )}
          </aside>

          {/* Right content */}
          <section className={styles.content}>
            <div className={styles.titleRow}>
              <h1 className={styles.h1}>
                {program.name}{" "}
                <span className={styles.accent}>{program.fullName}</span>
              </h1>
              <div className={styles.toggle} role="tablist" aria-label="View">
                <button
                  role="tab"
                  aria-selected={view === "daily"}
                  className={view === "daily" ? styles.toggleOn : ""}
                  onClick={() => setView("daily")}
                >
                  Daily
                </button>
                <button
                  role="tab"
                  aria-selected={view === "list"}
                  className={view === "list" ? styles.toggleOn : ""}
                  onClick={() => setView("list")}
                >
                  List
                </button>
              </div>
            </div>

            {view === "daily" ? (
              <>
                <div className={styles.stripWrap}>
                  <button
                    className={styles.arrow}
                    onClick={() => scrollStrip(-1)}
                    aria-label="Scroll days left"
                  >
                    ‹
                  </button>
                  <div className={styles.strip} ref={stripRef}>
                    {days.map((d) => (
                      <button
                        key={d.number}
                        className={[
                          styles.dayTab,
                          d.number === selected ? styles.dayTabOn : "",
                          d.rest ? styles.dayTabRest : "",
                          isDayComplete(d) ? styles.dayTabDone : "",
                        ].join(" ")}
                        onClick={() => setSelected(d.number)}
                        aria-current={d.number === selected}
                      >
                        {d.rest ? "Rest Day" : `Day ${d.number}`}
                        {isDayComplete(d) && (
                          <span aria-label="completed"> ✓</span>
                        )}
                      </button>
                    ))}
                  </div>
                  <button
                    className={styles.arrow}
                    onClick={() => scrollStrip(1)}
                    aria-label="Scroll days right"
                  >
                    ›
                  </button>
                </div>

                <div className={styles.dayCard}>
                  <div className={styles.dayHead}>
                    <p className={styles.kicker}>
                      Week {day.week} · Day {day.number}
                    </p>
                    <h2 className={styles.h2}>
                      {day.rest ? "Rest Day" : `Day ${day.number}'s Workout`}
                    </h2>
                    {refreshError && (
                      <div role="alert">
                        <p className={styles.banner}>{refreshError}</p>
                        <button type="button" className={styles.btnPrimary} onClick={refresh}>
                          Retry loading targets
                        </button>
                      </div>
                    )}
                  </div>
                  {day.rest ? (
                    <div className={styles.restBox}>
                      <p>
                        Recovery is part of the plan. Walk, stretch or sleep
                        well. Your next workout is Day{" "}
                        {day.number + 1 <= 28 ? day.number + 1 : day.number}.
                      </p>
                    </div>
                  ) : day.prescription?.status === "planned" &&
                      programInstanceId !== null ? (
                    <AdaptationRecommendations
                      key={day.prescription.id}
                      prescriptionId={day.prescription.id}
                      programInstanceId={programInstanceId}
                      exerciseNames={exerciseNames}
                      onApplied={refresh}
                      renderExercises={renderExerciseTimeline}
                    />
                  ) : (
                    renderExerciseTimeline()
                  )}
                  {isDayComplete(day) && day.number < days.length && (
                    <div className={styles.completeRow}>
                      <button
                        type="button"
                        className={styles.btnPrimary}
                        onClick={() => openDay(day.number + 1)}
                      >
                        Next Day →
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className={styles.pills}>
                  {[1, 2, 3, 4].map((w) => (
                    <button
                      key={w}
                      className={weekFilter === w ? styles.pillOn : styles.pill}
                      onClick={() => setWeekFilter(w)}
                    >
                      WEEK {w}
                    </button>
                  ))}
                  <button
                    className={
                      weekFilter === "all" ? styles.pillOn : styles.pill
                    }
                    onClick={() => setWeekFilter("all")}
                  >
                    VIEW ALL
                  </button>
                </div>
                <p className={styles.banner}>
                  This list view is an overview for planning purposes. Go back
                  to{" "}
                  <button
                    className={styles.linkBtn}
                    onClick={() => setView("daily")}
                  >
                    Daily View
                  </button>{" "}
                  to train.
                </p>

                {weeks.map((w) => (
                  <div key={w}>
                    {weekFilter === "all" && (
                      <h3 className={styles.weekHead}>Week {w}</h3>
                    )}
                    <div className={styles.listGrid}>
                      {listDays
                        .filter((d) => d.week === w)
                        .map((d) =>
                          d.rest ? (
                            <div
                              key={d.number}
                              className={`${styles.listCard} ${styles.listRest}`}
                            >
                              <h4>Day {d.number}</h4>
                              <p className={styles.restTitle}>Rest Day</p>
                              <p className={styles.metaSmall}>
                                Recover and stretch lightly
                              </p>
                            </div>
                          ) : (
                            <div
                              key={d.number}
                              className={`${styles.listCard} ${cardStyles.listCardLive}`}
                            >
                              <button
                                className={cardStyles.listOpen}
                                onClick={() => openDay(d.number)}
                              >
                                <h4>
                                  Day {d.number}
                                  {isDayComplete(d) && (
                                    <span className={styles.tick}> ✓</span>
                                  )}
                                </h4>
                                <p className={styles.metaSmall}>
                                  {d.exercises.length} Workouts |{" "}
                                  {d.totalMinutes} Mins · {d.title}
                                </p>
                              </button>
                              <div className={styles.thumbs}>
                                {d.exercises.map((e) => (
                                  <Link
                                    key={e.key}
                                    href={`/programs/${program.slug}/exercise/${e.key}`}
                                    className={`${styles.thumb} ${cardStyles.thumbBtn}`}
                                    title={`Open ${e.exercise.name}`}
                                    aria-label={`Open ${e.exercise.name} workout page`}
                                  >
                                    {e.exercise.name
                                      .split(" ")
                                      .map((s) => s[0])
                                      .join("")
                                      .slice(0, 2)}
                                  </Link>
                                ))}
                              </div>
                            </div>
                          ),
                        )}
                    </div>
                  </div>
                ))}
              </>
            )}
          </section>
        </div>
      </main>
    </>
  );
}

type Ex = DayWithPrescription["exercises"][number];
function formatTarget(set: PlannedSet): string {
  const effort = set.target_duration_seconds !== null
    ? `${set.target_duration_seconds} sec`
    : set.target_reps !== null
      ? `${set.target_reps} reps`
      : "Target unavailable";
  return set. target_weight_kg !== null
    ? `${effort} at ${set.target_weight_kg} kg`
    : effort;
}

function TimelineItem({
  e,
  slug,
  enrolled,
  checked,
  optional,
  recommendations,
}: {
  e: Ex;
  slug: string;
  enrolled: boolean;
  checked: boolean;
  optional?: boolean;
  recommendations?: ReactNode;
}) {
  const router = useRouter();
  const open = () => router.push(`/programs/${slug}/exercise/${e.key}`);
  return (
    <li className={styles.tItem}>
      <span
        className={checked ? styles.markerOn : styles.marker}
        role="img"
        aria-label={checked ? "Completed" : "Not completed"}
        >
          {checked ? "✓" : ""}
        </span>
        {recommendations && (
          <div style={{ gridColumn: "2 / -1" }}>
            {recommendations}
          </div>
        )}
      {/* The whole card opens this exercise's own workout page. */}
      <div
        className={`${styles.workoutCard} ${cardStyles.cardClickable}`}
        role="link"
        tabIndex={0}
        aria-label={`Open ${e.exercise.name} workout page`}
        onClick={open}
        onKeyDown={(ev) => {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            open();
          }
        }}
      >
        <div className={styles.cardThumb} aria-hidden="true">
          {e.exercise.name
            .split(" ")
            .map((s) => s[0])
            .join("")
            .slice(0, 2)}
          <span className={styles.badge}>{e.minutes} min</span>
          <span className={cardStyles.play}>▶</span>
        </div>
        <div className={styles.cardBody}>
          <h3>
            {e.exercise.name}
            {optional && <span className={styles.optTag}> optional</span>}
          </h3>
          <p>
            {enrolled
              ? e.plannedSets?.length
                ? e.plannedSets
                    .map((set) => `Set ${set.set_number}: ${formatTarget(set)}`)
                    .join(" · ")
                : "Saved targets unavailable"
              : `${e.sets} sets × ${e.reps} ${
                  e.exercise.id === "plank" || e.exercise.id === "wall-sit" ? "sec" : "reps"
                }`}
            {" · "}
            {e.exercise.muscle}
          </p>
          <p className={styles.equip}>{e.exercise.equipment}</p>
        </div>
        <span className={styles.info2} aria-hidden="true">
          →
        </span>
      </div>
    </li>
  );
}
