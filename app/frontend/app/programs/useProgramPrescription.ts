"use client";

import { useEffect, useMemo, useState, useCallback } from "react";

import { api } from "../../lib/auth";
import type { Program, ScheduledDay } from "./programsData";
import {
  applyPlannedTargets,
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

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const refresh = useCallback(() => setRefreshVersion((v) => v + 1), []);

  useEffect(() => {
    if (authLoading) return;

    if (userId === null) {
      setBaseline(null);
      setSchedule([]);
      setLoading(false);
      setError("You must be logged in to see your assessment and targets.");
      return;
    }

    let active = true;

    setLoading(true);
    setError("");
    setBaseline(null);
    setSchedule([]);

    // The stored plan is optional: if it cannot be loaded, the targets
    // calculated from the baseline are used and workouts still save.

    Promise.all([
      api<ProgramBaseline | null>(
        `/program-baselines/latest?program=${program.slug}`,
      ),
      api<PlannedDay[]>(`/adaptations/planned-schedule?program=${program.slug}`
      ),
    ])
      .then(([record, planned]) => {
        if (!active) return;
        setBaseline(record);
        setSchedule(planned);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load your program schedule.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [program.slug, userId, authLoading, refreshVersion]);

  const days = useMemo(
    () => 
      applyPlannedTargets
        (templateDays, schedule),
        [templateDays, schedule],
    );
    const programInstanceId = schedule[0]?.program_instance_id ?? null;

  return { days, baseline, schedule, programInstanceId, loading, error, refresh };
}
