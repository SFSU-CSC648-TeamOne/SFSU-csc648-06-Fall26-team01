
"use client";

import type { VolumePoint } from "../../lib/volumeSeries";

type Props = {
  points: VolumePoint[];
};

const UNIT = "kg·reps";

// Used when every workout has zero volume, so the axis stays finite.
const ZERO_RANGE_MAX = 100;

/** Round up to 1, 2, 5 or 10 × a power of ten (e.g. 400 -> 500, 1300 -> 2000). */
function niceMax(value: number) {
  if (!(value > 0)) return ZERO_RANGE_MAX;

  const magnitude = 10 ** Math.floor(Math.log10(value));
  const fraction = value / magnitude;
  const nice =
    fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;

  return nice * magnitude;
}

function formatVolume(value: number) {
  return value.toLocaleString(undefined, {
    maximumFractionDigits: 1,
  });
}

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function VolumeChart({ points }: Props) {
  if (points.length === 0) return null;

  const values = points.map((point) =>
    Number.isFinite(point.value) ? Math.max(0, point.value) : 0
  );

  const chartMax = niceMax(Math.max(...values));

  const width = 600;
  const height = 240;
  const left = 52;
  const right = 24;
  const top = 28;
  const bottom = 34;

  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;

  // Evenly spaced by workout order; a single workout sits in the middle.
  const x = (index: number) =>
    left +
    (points.length === 1
      ? plotWidth / 2
      : (index / (points.length - 1)) * plotWidth);

  const y = (value: number) =>
    top + ((chartMax - value) / chartMax) * plotHeight;

  const path = values
    .map(
      (value, index) =>
        `${index === 0 ? "M" : "L"} ${x(index)} ${y(value)}`
    )
    .join(" ");

  const showLabel = (index: number) =>
    points.length <= 5 ||
    index === 0 ||
    index === points.length - 1;

  const first = points[0];
  const last = points[points.length - 1];

  const ariaLabel =
    points.length === 1
      ? `Training volume per workout: 1 workout on ${first.label}, ` +
        `${formatVolume(values[0])} ${UNIT}`
      : `Training volume per workout: ${points.length} workouts from ` +
        `${first.label} to ${last.label}, latest ` +
        `${formatVolume(values[values.length - 1])} ${UNIT}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={ariaLabel}
      style={{
        display: "block",
        width: "100%",
        height: "auto",
        marginTop: 18,
      }}
    >
      <text
        x={left - 8}
        y={top - 14}
        textAnchor="end"
        fontSize={11}
        fill="var(--slate, #8e98a8)"
      >
        {UNIT}
      </text>

      {[0, 1, 2, 3, 4].map((step) => {
        const value = (chartMax * step) / 4;
        const lineY = y(value);

        return (
          <g key={step}>
            <line
              x1={left}
              y1={lineY}
              x2={width - right}
              y2={lineY}
              stroke="currentColor"
              opacity={step === 0 ? 0.25 : 0.12}
            />

            <text
              x={left - 8}
              y={lineY + 4}
              textAnchor="end"
              fontSize={11}
              fill="var(--slate, #8e98a8)"
            >
              {formatVolume(value)}
            </text>
          </g>
        );
      })}

      {points.length > 1 && (
        <path
          d={path}
          fill="none"
          stroke="var(--blue, #4f7cff)"
          strokeWidth={3}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}

      {values.map((value, index) => (
        <circle
          key={points[index].id}
          cx={x(index)}
          cy={y(value)}
          r={5}
          fill="var(--lime, #a7d46f)"
          stroke="var(--blue, #4f7cff)"
          strokeWidth={2}
        >
          <title>
            {`${formatDateTime(points[index].performedAt)}: ` +
              `${formatVolume(value)} ${UNIT}`}
          </title>
        </circle>
      ))}

      {points.map((point, index) =>
        showLabel(index) ? (
          <text
            key={point.id}
            x={x(index)}
            y={height - 8}
            textAnchor="middle"
            fontSize={12}
            fill="var(--slate, #8e98a8)"
          >
            {point.label}
          </text>
        ) : null
      )}
    </svg>
  );
}
