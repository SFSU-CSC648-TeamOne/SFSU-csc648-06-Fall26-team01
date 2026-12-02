
"use client";

export type TrendConfidence =
  | "insufficient"
  | "preliminary"
  | "robust";

export type MovementGroupProgress = {
  id: number;
  name: string;
  change_pct: number | null;
  exercise_count: number;
  observation_count: number;
  confidence: TrendConfidence;
  explanation?: string | null;
};

type Props = {
  groups: MovementGroupProgress[];
};

function confidenceLabel(value: TrendConfidence) {
  switch (value) {
    case "robust":
      return "Robust trend";
    case "preliminary":
      return "Preliminary trend";
    default:
      return "Insufficient data";
  }
}

export default function MovementGroupChart({ groups }: Props) {
  const sorted = [...groups].sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  if (sorted.length === 0) {
    return <p>No movement-group history available.</p>;
  }

  return (
    <section aria-label="Movement group progress">
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 16,
        }}
      >
        {sorted.map((group) => {
          const valid =
            group.change_pct !== null &&
            Number.isFinite(group.change_pct) &&
            group.confidence !== "insufficient";

          const change = valid ? group.change_pct! : null;

          const status =
            change === null || change === 0
              ? "neutral"
              : change > 0
                ? "positive"
                : "negative";

          const color =
            status === "positive"
              ? "#4ade80"
              : status === "negative"
                ? "#f87171"
                : "#a3a3a3";

          return (
            <article
              key={group.id}
              style={{
                padding: 20,
                borderRadius: 16,
                border: "1px solid var(--border, #333)",
                background: "var(--card, #171717)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <h3 style={{ margin: 0 }}>{group.name}</h3>

                <span
                  style={{
                    color,
                    fontWeight: 700,
                    fontSize: 20,
                  }}
                >
                  {change === null
                    ? "N/A"
                    : `${change > 0 ? "+" : ""}${change.toFixed(1)}%`}
                </span>
              </div>

              <div
                style={{
                  marginTop: 18,
                  height: 7,
                  borderRadius: 10,
                  background: "rgba(128,128,128,0.18)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width:
                      change === null
                        ? "0%"
                        : `${Math.min(Math.abs(change), 100)}%`,
                    background: color,
                    borderRadius: 10,
                    transition: "width 0.3s ease",
                  }}
                />
              </div>

              <p
                style={{
                  color,
                  fontSize: 12,
                  fontWeight: 600,
                  marginTop: 14,
                }}
              >
                {confidenceLabel(group.confidence)}
              </p>

              <p style={{ fontSize: 13, opacity: 0.7 }}>
                {group.exercise_count} contributing exercises
              </p>

              <p style={{ fontSize: 13, opacity: 0.7 }}>
                {group.observation_count} observations
              </p>

              {group.explanation && (
                <p style={{ fontSize: 13, opacity: 0.7 }}>
                  {group.explanation}
                </p>
              )}
            </article>
          );
        })}
      </div>

      <p style={{ marginTop: 20, fontSize: 13, opacity: 0.65 }}>
        Group trends summarize comparable exercise performance.
        They do not directly measure strength.
      </p>
    </section>
  );
}
