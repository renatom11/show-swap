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

/** Another table at a show has this name already. Whoever comes second is not accused of anything: they add what tells the two apart. */
export class NameTakenError extends ValidationError {
  constructor(readonly holder: { show_vendor_id: number; name: string; booth: string }, readonly suggestion: string, where = "this show") {
    const name = holder.name.trim().replace(/^the /i, "");
    super(`There is already ${/^[aeiou]/i.test(name) ? "an" : "a"} ${name} at ${where}${holder.booth ? `, booth ${holder.booth}` : ""}. Add what tells you apart, such as your town: ${suggestion}`);
    this.name = "NameTakenError";
  }
}
/** The name of a vendor points at another table of the show (pointsAt in src/lib/look-alike.ts). */
export class OtherTableError extends ValidationError {
  constructor(what: string, where = "") {
    super(`This names another table ${where ? `at ${where}` : "here"} (${what}). Use your own shop’s name`);
    this.name = "OtherTableError";
  }
}
/** A name that belongs to the organizer of a show, or to the site itself (posesAs in ./old-names.ts). */
export class PosingError extends OtherTableError {
  constructor(message: string) {
    super("");
    this.message = message;
    this.name = "PosingError";
  }
}
/** The organizer took a table with this name or number off their show (./stops). */
export class ClosedHereError extends ValidationError {
  constructor(readonly what: "name" | "booth", message: string, /** The show. */ readonly at: number) {
    super(message);
    this.name = "ClosedHereError";
  }
}
