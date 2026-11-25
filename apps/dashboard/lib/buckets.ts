// Pure date/bucketing logic, no db access: everything is local calendar time.

export type Span = { startedAt: string; endedAt: string | null };
export type Bucket = { start: Date; end: Date };

/** Local calendar arithmetic (DST-safe, unlike adding 24h of milliseconds). */
export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Monday 00:00 (local) of the week containing `d`. */
export function startOfWeek(d: Date): Date {
  return addDays(startOfDay(d), -((d.getDay() + 6) % 7));
}

export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

/** `YYYY-MM-DD` of the local date. */
export function formatDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local midnight of a `YYYY-MM-DD` string (the string must be a valid date). */
export function parseDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Milliseconds of `span` inside `bucket`; a running span counts up to `now`. */
export function overlapMs(span: Span, bucket: Bucket, now: Date): number {
  const from = Math.max(new Date(span.startedAt).getTime(), bucket.start.getTime());
  const to = Math.min(span.endedAt ? new Date(span.endedAt).getTime() : now.getTime(), bucket.end.getTime());
  return Math.max(0, to - from);
}

/** Tracked milliseconds per bucket. Spans are clipped at bucket boundaries, so an entry crossing midnight is split. */
export function bucketTotals(spans: Span[], buckets: Bucket[], now: Date): number[] {
  return buckets.map((b) => spans.reduce((sum, s) => sum + overlapMs(s, b, now), 0));
}

/**
 * Tracked milliseconds per weekday (Mon = 0 … Sun = 6) and local hour (0–23) inside `range`. Spans are split at every
 * local hour boundary and clipped to the range; a running span counts up to `now`.
 */
export function hourlyHeatmap(spans: Span[], range: Bucket, now: Date): number[][] {
  const grid = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  for (const s of spans) {
    const from = Math.max(new Date(s.startedAt).getTime(), range.start.getTime());
    const to = Math.min(s.endedAt ? new Date(s.endedAt).getTime() : now.getTime(), range.end.getTime());
    let cursor = from;
    while (cursor < to) {
      const d = new Date(cursor);
      const hourEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime();
      const next = Math.min(to, hourEnd > cursor ? hourEnd : cursor + 3_600_000);
      grid[(d.getDay() + 6) % 7][d.getHours()] += next - cursor;
      cursor = next;
    }
  }
  return grid;
}
