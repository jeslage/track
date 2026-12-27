/** What a failed call to TrackApi carries. The same on every transport (in-process, HTTP). */
export type ApiFailure = {
  /** English text, always present (a CLI or a log can print it). */
  message: string;
  /** "area.name" of a broken rule, for the UI to word in the person's language (see the `errors` messages). */
  code?: string;
  params?: Record<string, string | number>;
  /** Per-field problems of an invalid input: the field path and a message key. */
  fieldErrors?: Record<string, string>;
};

/** The wire format of one call. */
export type ApiEnvelope<T = unknown> = { ok: true; data: T } | ({ ok: false } & ApiFailure);

/** Thrown by every TrackApi method on failure. */
export class ApiError extends Error implements ApiFailure {
  code?: string;
  params?: Record<string, string | number>;
  fieldErrors?: Record<string, string>;
  /** The HTTP status when the call went over the network and failed before reaching a rule (401, 404, 500, ...). */
  status?: number;

  constructor(failure: ApiFailure, status?: number) {
    super(failure.message);
    this.name = "ApiError";
    this.code = failure.code;
    this.params = failure.params;
    this.fieldErrors = failure.fieldErrors;
    this.status = status;
  }
}
