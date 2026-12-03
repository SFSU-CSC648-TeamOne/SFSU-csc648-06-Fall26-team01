"use client";

import { useEffect, useMemo, useState } from "react";

import { api } from "../../lib/auth";
import type { Program, ScheduledDay } from "./programsData";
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

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (authLoading) return;

    if (userId === null) {
      setBaseline(null);
      setSchedule([]);
      setLoading(false);
      return;
    }

    let active = true;

    setLoading(true);
    setError("");
    setBaseline(null);
    setSchedule([]);

    // The stored plan is optional: if it cannot be loaded, the targets
    // calculated from the baseline are used and workouts still save.
    const loadSchedule = api<PlannedDay[]>(
      `/adaptations/planned-schedule?program=${program.slug}`,
    ).catch(() => [] as PlannedDay[]);

    Promise.all([
      api<ProgramBaseline | null>(
        `/program-baselines/latest?program=${program.slug}`,
      ),
      loadSchedule,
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
              : "Could not load the assessment.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [program.slug, userId, authLoading, refreshKey]);

  const days = useMemo(
    () =>
      applyPlannedTargets(
        personalizeSchedule(program, templateDays, baseline),
        schedule,
      ),
    [program, templateDays, baseline, schedule],
  );

  return {
    days, baseline, schedule, loading, error,
    refresh: () => setRefreshKey((key) => key + 1),
  };
}
