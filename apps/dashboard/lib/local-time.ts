// Pure: `datetime-local` values (`YYYY-MM-DDTHH:mm`, local time) from instants.

/** ISO instant to a `datetime-local` value, in local time, seconds dropped. */
export function toLocalInput(iso: string | Date): string {
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

/** Now as a `datetime-local` value, e.g. for an input's `max`. */
export const localNow = () => toLocalInput(new Date());
