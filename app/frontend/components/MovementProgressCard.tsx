
"use client";

import "./MovementProgressCard.css";
import type { ProgressPoint } from "../lib/progressCalculations";

type Props = {
  title: string;
  points: ProgressPoint[];
};

export default function MovementProgressCard({
  title,
  points,
}: Props) {
  const latest = points[points.length - 1];
  const change = latest?.changePercent ?? null;

  const status =
    change === null || change === 0
      ? "neutral"
      : change > 0
        ? "positive"
        : "negative";

  const values = points.map((point) => point.value);
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 1);
  const range = max - min || 1;

  const chartPoints = points
    .map((point, index) => {
      const x =
        points.length === 1
          ? 50
          : (index / (points.length - 1)) * 100;

      const y = 90 - ((point.value - min) / range) * 80;

      return `${x},${y}`;
    })
    .join(" ");

  return (
    <section className={`movement-card ${status}`}>
      <div className="movement-card-header">
        <h3>{title}</h3>

        <span className="movement-change">
          {change === null
            ? "Not enough data"
            : `${change > 0 ? "+" : ""}${change}%`}
        </span>
      </div>

      {points.length === 0 ? (
        <p>No completed workouts yet.</p>
      ) : (
        <>
          <svg
            viewBox="0 0 100 100"
            role="img"
            aria-label={`${title} progress chart`}
            className="movement-chart"
          >
            <polyline
              points={chartPoints}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>

          <div className="movement-card-footer">
            <span>{points.length} recorded workouts</span>
            <strong>{latest.value.toLocaleString()}</strong>
          </div>
        </>
      )}
    </section>
  );
}
