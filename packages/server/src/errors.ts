/** An error the person can act on. Sent to the UI as { error } with this status. */
export class HttpError extends Error {
  constructor(
    readonly status: 400 | 404 | 409 | 500 | 503,
    message: string,
  ) {
    super(message);
  }
}

export const bad = (message: string): HttpError => new HttpError(400, message);
export const missing = (message: string): HttpError => new HttpError(404, message);
