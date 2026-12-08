
import { volume, type RecordDetail } from "./records";

export const MAX_VOLUME_POINTS = 10;

export type VolumePoint = {
  id: number;
  performedAt: string;
  label: string;
  value: number;
};

// Unparseable dates sort first, so they are the first to be dropped by the latest-N cut.
const timeOf = (record: RecordDetail) => {
  const time = Date.parse(record.performed_at);
  return Number.isFinite(time) ? time : -Infinity;
};

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });

/**
 * Training volume for the latest workouts, oldest first.
 * Same rule as volume(): completed sets only, reps × kg.
 */
export function buildVolumeSeries(
  records: RecordDetail[],
  max = MAX_VOLUME_POINTS
): VolumePoint[] {
  return [...records]
    .sort((a, b) => timeOf(a) - timeOf(b) || a.id - b.id)
    .slice(-max)
    .map((record) => ({
      id: record.id,
      performedAt: record.performed_at,
      label: shortDate(record.performed_at),
      value: volume(record),
    }));
}

/**
 * Percent change from the first to the last point, rounded.
 * null when the first workout has no volume (a change from 0 has no percentage).
 */
export function volumeChange(points: VolumePoint[]): number | null {
  const first = points[0]?.value ?? 0;
  const last = points[points.length - 1]?.value ?? 0;

  return first > 0
    ? Math.round(((last - first) / first) * 100)
    : null;
}
