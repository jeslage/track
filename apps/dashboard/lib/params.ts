/** A route segment as typed, or `null` when its `%` escapes are malformed (the page then answers 404, not 500). */
export function decodeParam(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}
