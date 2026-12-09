"use client";

import { useEffect, useRef, useState } from "react";

import {
  applyProgramAdaptations,
  previewProgramAdaptations,
  type ProgramAdaptationCandidate,
  type ProgramAdaptationExcluded,
  type ProgramAdaptationPreviewResponse,
} from "../lib/adaptiveEngine";

/** One adjustment the user just approved for a single workout. */

export type ApprovedChange = {
  prescription_set_id: number;
  exercise_id?: number;
  adjustment_type: "reps" | "duration" | "weight";
  previous_value: number;
  approved_value: number;
};


type Props = {
  programInstanceId: number;
  sourcePrescriptionId: number;
  changes: ApprovedChange[];
  exerciseNames?: Record<number, string>;
  onApplied?: () => void;
};

type Preview = {
  change: ApprovedChange;
  // Reused on retries so a repeated click cannot apply the change twice.
  requestKey: string;
  data: ProgramAdaptationPreviewResponse | null;
  error: string;
  selected: Set<number>;
  applied: string;
};

const REASON_LABELS: Record<
  ProgramAdaptationExcluded["reason"],
  string
> = {
  phase_unclassified: "workout phase not set",
  deload_protected: "deload week",
  assessment_protected: "assessment week",
  phase_not_eligible: "phase not eligible",
  workout_history_exists: "already logged",
  missing_matching_set: "no matching set",
  ambiguous_matching_sets: "more than one matching set",
  set_has_recorded_performance: "set already performed",
  target_metric_missing: "no comparable target",
  proposed_target_invalid: "new target not valid",
};

function newRequestKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function unit(type: ProgramAdaptationCandidate["adjustment_type"]) {
  if (type === "weight") return "kg";
  if (type === "duration") return "sec";
  return "reps";
}

function summarizeExcluded(
  excluded: ProgramAdaptationExcluded[]
): string {
  const counts = new Map<string, number>();

  for (const item of excluded) {
    const label = REASON_LABELS[item.reason] ?? item.reason;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([label, count]) => `${count} ${label}`)
    .join(", ");
}

export default function ProgramPropagation({
  programInstanceId,
  sourcePrescriptionId,
  changes,
  exerciseNames = {},
  onApplied,
}: Props) {
  const [previews, setPreviews] = useState<Preview[]>([]);
  const [loading, setLoading] = useState(true);
  const [applyingKey, setApplyingKey] = useState("");

  const keys = useRef(new Map<number, string>());

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);

      const loaded = await Promise.all(
        changes.map(async (change): Promise<Preview> => {
          let requestKey = keys.current.get(
            change.prescription_set_id
          );

          if (!requestKey) {
            requestKey = newRequestKey();
            keys.current.set(
              change.prescription_set_id,
              requestKey
            );
          }

          try {
            const data = await previewProgramAdaptations(
              programInstanceId,
              {
                prescription_id: sourcePrescriptionId,
                prescription_set_id: change.prescription_set_id,
                adjustment_type: change.adjustment_type,
                previous_value: change.previous_value,
                approved_value: change.approved_value,
              }
            );

            return {
              change,
              requestKey,
              data,
              error: "",
              selected: new Set(),
              applied: "",
            };
          } catch (err) {
            return {
              change,
              requestKey,
              data: null,
              error:
                err instanceof Error
                  ? err.message
                  : "Could not preview the later workouts.",
              selected: new Set(),
              applied: "",
            };
          }
        })
      );

      if (!active) return;

      setPreviews(loaded);
      setLoading(false);
    }

    void load();

    return () => {
      active = false;
    };
  }, [programInstanceId, sourcePrescriptionId, changes]);

  function update(
    index: number,
    patch: (item: Preview) => Preview
  ) {
    setPreviews((current) =>
      current.map((item, i) => (i === index ? patch(item) : item))
    );
  }

  function toggle(index: number, setId: number, checked: boolean) {
    update(index, (item) => {
      const selected = new Set(item.selected);

      if (checked) selected.add(setId);
      else selected.delete(setId);

      return { ...item, selected, error: "" };
    });
  }

  function toggleAll(index: number, checked: boolean) {
    update(index, (item) => ({
      ...item,
      selected: new Set(
        checked
          ? (item.data?.candidates ?? []).map(
              (candidate) => candidate.prescription_set_id
            )
          : []
      ),
      error: "",
    }));
  }

  async function apply(index: number) {
    const item = previews[index];

    if (!item?.data || applyingKey) return;

    const chosen = item.data.candidates.filter((candidate) =>
      item.selected.has(candidate.prescription_set_id)
    );

    if (chosen.length === 0) {
      update(index, (current) => ({
        ...current,
        error: "Select at least one later workout.",
      }));
      return;
    }

    const confirmed = window.confirm(
      `Change ${chosen.length} later set` +
        `${chosen.length === 1 ? "" : "s"} to the new target?\n\n` +
        "Only workouts you have not done yet are changed."
    );

    if (!confirmed) return;

    setApplyingKey(item.requestKey);

    try {
      const response = await applyProgramAdaptations(
        programInstanceId,
        {
          source_approval_id: item.data.source_approval_id,
          request_key: item.requestKey,
          selections: chosen.map((candidate) => ({
            prescription_set_id: candidate.prescription_set_id,
            expected_previous_value: candidate.current_value,
            expected_proposed_value: candidate.proposed_value,
          })),
        }
      );

      update(index, (current) => ({
        ...current,
        selected: new Set(),
        error: "",
        applied:
          response.status === "already_applied"
            ? "This change was already applied."
            : `${response.updated_set_count} later set` +
              `${response.updated_set_count === 1 ? "" : "s"} updated.`,
      }));

      onApplied?.();
    } catch (err) {
      update(index, (current) => ({
        ...current,
        error:
          err instanceof Error
            ? err.message
            : "Could not apply the change.",
      }));
    } finally {
      setApplyingKey("");
    }
  }

  return (
    <section
      aria-label="Apply to later workouts"
      style={{
        marginTop: 28,
        padding: 20,
        border: "1px solid rgba(167,212,111,0.3)",
      }}
    >
      <h3 style={{ fontSize: 18, margin: 0 }}>
        Apply to later workouts?
      </h3>

      <p
        style={{
          marginTop: 8,
          fontSize: 13,
          lineHeight: 1.6,
          color: "var(--slate, #8490a5)",
        }}
      >
        Choose which upcoming workouts should use the new
        target. Deload and assessment weeks are protected,
        and workouts you have already done are never changed.
      </p>

      {loading && (
        <p role="status" style={{ marginTop: 16 }}>
          Checking your later workouts...
        </p>
      )}

      {!loading &&
        previews.map((item, index) => {
          const candidates = item.data?.candidates ?? [];
          const excluded = item.data?.excluded ?? [];
          const type = item.change.adjustment_type;

          const exerciseId =
            item.change.exercise_id ??
            candidates[0]?.exercise_id;

          const exerciseName =
            exerciseId !== undefined
              ? exerciseNames[exerciseId] ?? `Exercise #${exerciseId}`
              : "Approved change";


          return (
            <div
              key={item.change.prescription_set_id}
              style={{
                marginTop: 20,
                paddingTop: 16,
                borderTop: "1px solid rgba(244,241,234,0.12)",
              }}
            >

            <p style={{ fontSize: 14, fontWeight: 600 }}>
              {exerciseName}
              {": "}
              {item.change.previous_value} {"→"}{" "}
              {item.change.approved_value} {unit(type)}
            </p>


              {item.applied && (
                <p
                  role="status"
                  style={{
                    marginTop: 10,
                    color: "var(--lime, #a7d46f)",
                  }}
                >
                  {item.applied}
                </p>
              )}

              {item.error && (
                <p
                  role="alert"
                  style={{
                    marginTop: 10,
                    color: "var(--red, #ef4444)",
                  }}
                >
                  {item.error}
                </p>
              )}

              {item.data && candidates.length === 0 && !item.applied && (
                <p
                  style={{
                    marginTop: 10,
                    fontSize: 13,
                    color: "var(--slate, #8490a5)",
                  }}
                >
                  No later workout can take this change yet
                  {excluded.length > 0
                    ? ` (${summarizeExcluded(excluded)}).`
                    : "."}
                </p>
              )}

              {candidates.length > 0 && (
                <>
                  <label
                    style={{
                      display: "flex",
                      gap: 10,
                      alignItems: "center",
                      marginTop: 12,
                      fontSize: 13,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={
                        item.selected.size === candidates.length
                      }
                      disabled={applyingKey !== ""}
                      onChange={(event) =>
                        toggleAll(index, event.target.checked)
                      }
                    />
                    Select all {candidates.length}
                  </label>

                  <ul
                    style={{
                      listStyle: "none",
                      padding: 0,
                      margin: "10px 0 0",
                      display: "grid",
                      gap: 8,
                    }}
                  >
                    {candidates.map((candidate) => (
                      <li key={candidate.prescription_set_id}>
                        <label
                          style={{
                            display: "flex",
                            gap: 10,
                            alignItems: "center",
                            fontSize: 13,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={item.selected.has(
                              candidate.prescription_set_id
                            )}
                            disabled={applyingKey !== ""}
                            onChange={(event) =>
                              toggle(
                                index,
                                candidate.prescription_set_id,
                                event.target.checked
                              )
                            }
                          />
                          <span>
                            Week {candidate.program_week} · Day{" "}
                            {candidate.program_day} · Set{" "}
                            {candidate.set_number}:{" "}
                            {candidate.current_value} {"→"}{" "}
                            {candidate.proposed_value}{" "}
                            {unit(candidate.adjustment_type)}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>

                  {excluded.length > 0 && (
                    <p
                      style={{
                        marginTop: 10,
                        fontSize: 12,
                        color: "var(--slate, #8490a5)",
                      }}
                    >
                      Not included: {summarizeExcluded(excluded)}.
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={
                      item.selected.size === 0 || applyingKey !== ""
                    }
                    onClick={() => void apply(index)}
                    style={{
                      marginTop: 14,
                      padding: "12px 18px",
                      border: 0,
                      background: "var(--lime, #a7d46f)",
                      color: "#14180e",
                      fontSize: 12,
                      fontWeight: 700,
                      opacity:
                        item.selected.size === 0 ||
                        applyingKey !== ""
                          ? 0.5
                          : 1,
                    }}
                  >
                    {applyingKey === item.requestKey
                      ? "Applying..."
                      : `Apply to ${item.selected.size} later set` +
                        `${item.selected.size === 1 ? "" : "s"}`}
                  </button>
                </>
              )}
            </div>
          );
        })}
    </section>
  );
}
