/** The acting user does not own / may not touch this row. UI: show 403-style message. */
export class NotAllowedError extends Error {
  readonly code = "not_allowed";
  constructor(message = "You are not allowed to do that") {
    super(message);
    this.name = "NotAllowedError";
  }
}

/** The row does not exist. UI: notFound(). */
export class NotFoundError extends Error {
  readonly code = "not_found";
  constructor(message = "Not found") {
    super(message);
    this.name = "NotFoundError";
  }
}

/** Bad input or an illegal state transition. `message` is safe to show to the user. */
export class ValidationError extends Error {
  readonly code = "invalid";
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}
