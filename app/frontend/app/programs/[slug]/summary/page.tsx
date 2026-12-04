"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo } from "react";
import Navbar from "../../../../components/Navbar";
import { useAuth } from "../../../../lib/auth";
import { useProgramPrescription } from "../../useProgramPrescription";
import { getProgram, buildSchedule, Program } from "../../programsData";
import styles from "../../programs.module.css";

export default function ProgramSummaryPage() {
  const { slug } = useParams<{ slug: string }>();
  const program = getProgram(slug);

  if (!program) {
    return (
      <main className={styles.page}>
        <Navbar />
        <p className={styles.banner}>Program not found.</p>
      </main>
    );
  }

  return <ProgramSummary program={program} />;
}

function ProgramSummary({ program }: { program: Program }) {
  const slug = program.slug;
  const { user, loading: authLoading } = useAuth();
  const templateDays = useMemo(() => buildSchedule(program), [program]);
  const {
    days,
    schedule,
    programInstanceId,
    completedPrescriptionIds,
    completionError,
    loading,
    error,
    refresh,
  } = useProgramPrescription(program, templateDays, user?.id ?? null, authLoading);

  if (authLoading || loading) {
    return (
      <main className={styles.page}>
        <Navbar />
        <p className={styles.banner}>Loading your program summary...</p>
      </main>
    );
  }

  if (user && (error || completionError)) {
    return (
      <main className={styles.page}>
        <Navbar />
        <p className={styles.banner} role="alert">{error || completionError}</p>
        <button type="button" className={styles.btnPrimary} onClick={refresh}>
          Retry
        </button>
      </main>
    );
  }

  if (programInstanceId === null) {
    return (
      <main className={styles.page}>
        <Navbar />
        <p className={styles.banner}>No active training plan to summarize.</p>
        <Link href={`/programs/${slug}`} className={styles.back}>
          ← Back to Program
        </Link>
      </main>
    );
  }

  const completedIds = new Set(completedPrescriptionIds);
  const workoutDays = days.flatMap((day) =>
    day.rest || !day.prescription
      ? []
      : [{ ...day, completed: completedIds.has(day.prescription.id) }],
  );
  const completedCount = workoutDays.filter((day) => day.completed).length;
  const totalWorkouts = workoutDays.length;
  const isComplete = totalWorkouts > 0 && completedCount === totalWorkouts;
  const canOpenFinalAssessment =
    schedule.length > 0 &&
    schedule.every(
      ({ status }) => status === "completed" || status === "skipped",
    );
  const percent = totalWorkouts > 0
    ? Math.floor((completedCount / totalWorkouts) * 100)
    : 0;

  return (
    <>
      <Navbar />

      <main className={styles.page}>
        <div style={{ maxWidth: 900, margin: "0 auto", padding: "30px 20px" }}>
          <Link href={`/programs/${slug}`} className={styles.back}>
            ← Back to Program
          </Link>

          <p className={styles.kicker}>PROGRAM COMPLETION</p>

          <h1 className={styles.h1}>
            {program.name}{" "}
            <span>{isComplete ? "Complete." : "Summary."}</span>
          </h1>

          <div
            style={{
              padding: 24,
              margin: "24px 0",
              borderRadius: 16,
              background: "var(--card, #252b38)",
            }}
          >
            <h2>
              {completedCount} / {totalWorkouts} workout days completed
            </h2>

            <div
              style={{
                height: 12,
                background: "rgba(255,255,255,0.12)",
                borderRadius: 20,
                overflow: "hidden",
                marginTop: 16,
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: `${percent}%`,
                  background: "var(--lime, #b6f36b)",
                  transition: "width 0.3s ease",
                }}
              />
            </div>

            <p style={{ marginTop: 12 }}>{percent}% complete</p>

            {isComplete && (
              <h3 style={{ marginTop: 20 }}>
                Congratulations! You completed the {program.fullName}.
              </h3>
            )}
          </div>

          {canOpenFinalAssessment && (
            <div style={{ margin: "0 0 24px" }}>
              <Link
                href={`/assessment/${slug}?enrollment=${programInstanceId}`}
                className={styles.btnPrimary}
              >
                Open final assessment →
              </Link>
            </div>
          )}
          
          <h2 style={{ marginBottom: 16 }}>Workout History</h2>

          {workoutDays.map((day) => (
            <div
              key={day.number}
              style={{
                padding: 18,
                marginBottom: 12,
                borderRadius: 12,
                background: "var(--card, #252b38)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 16,
                flexWrap: "wrap",
              }}
            >
              <div>
                <strong>
                  Day {day.number} — {day.title}
                </strong>
                <p style={{ marginTop: 6, opacity: 0.7 }}>Week {day.week}</p>
              </div>

              <div style={{ textAlign: "right" }}>
                {day.completed ? (
                  <strong>Completed ✓</strong>
                ) : (
                  <span style={{ opacity: 0.65 }}>Not completed</span>
                )}
              </div>
            </div>
          ))}

          <div style={{ marginTop: 24 }}>
            <Link href={`/programs/${slug}`} className={styles.btnPrimary}>
              Return to Program
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
