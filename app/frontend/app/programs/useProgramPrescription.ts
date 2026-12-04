"use client";

import { useEffect, useMemo, useState, useRef, useCallback } from "react";

import { api } from "../../lib/auth";
import { buildSchedule, legacyProgram, type Program, type ScheduledDay } from "./programsData";
import {
  applyPlannedTargets,
  personalizeSchedule,
  type PlannedDay,
  type ProgramBaseline,
} from "./prescription";

export function useProgramPrescription(
  program: Program,
  templateDays: ScheduledDay[],
  userId: number | null,
  authLoading: boolean,
) {
  const [baseline, setBaseline] = useState<ProgramBaseline | null>(null);
  const [schedule, setSchedule] = useState<PlannedDay[]>([]);
  const [completedPrescriptionIds, setCompletedPrescriptionIds] = useState<number[]>([]);
  const [completionError, setCompletionError] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const loadedPlanKey = useRef<string | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const refresh = useCallback(() => setRefreshVersion((v) => v + 1), []);

  useEffect(() => {
    if (authLoading) {
      loadedPlanKey.current = null;
     return;
    }

    if (userId === null) {
      loadedPlanKey.current = null;
      setRefreshError("");
      setBaseline(null);
      setSchedule([]);
      // clear stale completion when user signs out or reloads
      setCompletedPrescriptionIds([]);
      setCompletionError("");
      setLoading(false);
      setError("You must be logged in to see your assessment and targets.");
      return;
    }

    let active = true;
    const planKey = `${userId}:${program.slug}`;
    const refreshingLoadedPlan = loadedPlanKey.current === planKey;

    setRefreshError("");
    if (!refreshingLoadedPlan) {
      loadedPlanKey.current = null;
      setLoading(true);
      setError("");
      setBaseline(null);
      setSchedule([]);
      setCompletedPrescriptionIds([]);
      setCompletionError("");
    }

    Promise.all([
      api<ProgramBaseline | null>(
        `/program-baselines/latest?program=${program.slug}`,
      ),
      api<PlannedDay[]>(`/adaptations/planned-schedule?program=${program.slug}`
      ),
    ])
      .then(async ([record, planned]) => {
        if (!active) return;

        const instanceId = planned[0]?.program_instance_id;
        let completed: number[] = [];
        let progressError = "";

        if (instanceId != null) {
          try {
            completed = await api<number[]>(
              `/workout-records/program-completion?program_instance_id=${instanceId}`,
            );
          } catch (err) {
            progressError =
              err instanceof Error ? err.message : "Could not load workout completion.";
          }
        }

        if (!active) return; // Protects against old request 
                // updating page after user switches programs.
        setBaseline(record);
        setSchedule(planned);
        loadedPlanKey.current = planKey;
        setCompletedPrescriptionIds(completed);
        setCompletionError(progressError);
      })
      .catch((err) => {
        if (!active) return;

        const message =
          err instanceof Error ? err.message : "Could not load your program schedule.";

        if (refreshingLoadedPlan) {
          setRefreshError(message);
        } else {
          setError(message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [program.slug, userId, authLoading, refreshVersion]);

  const days = useMemo(() => {
    const useLegacy = schedule.length > 0 && baseline && program.recordedAssessmentAnchor &&
      !baseline.results.some((row) => row.exercise_id === program.recordedAssessmentAnchor);
    const selected = useLegacy ? legacyProgram(program.slug) : program;
    const templates = useLegacy ? buildSchedule(selected) : templateDays;
    return applyPlannedTargets(personalizeSchedule(selected, templates, baseline), schedule);
  }, [program, templateDays, baseline, schedule]);

  const programInstanceId = schedule[0]?.program_instance_id ?? null;

  return { days, baseline, schedule, programInstanceId, completedPrescriptionIds, completionError, refreshError, loading, error, refresh };
}
