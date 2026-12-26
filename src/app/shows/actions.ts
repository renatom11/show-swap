"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { tapId } from "@/lib/tap";
import { MAX_ADDRESS, MAX_ENTRY, MAX_HELP_DESK, MAX_PARKING, MAX_TABLES_IN_HALL, NotAllowedError, NotFoundError, SameNameError, ValidationError, callOffShow, createShow, deleteShow, getShow, movedEnd, once, putShowOn, repeatShow, setShowHours, updateShow, usualPicture, type ShowInput, type Twin } from "@/lib/data";
import { formatDateRange, isValidTimeZone } from "@/lib/format";
import { readHoursField, type DayHours } from "@/lib/hours";
import type { Show } from "@/lib/types";
import type { FormState as Said } from "../cards/_lib/options";
import { text, type FormState } from "../_lib/form";

export type ShowField = "name" | "starts_on" | "ends_on" | "timezone" | "venue" | "city" | "region" | "description" | "tables" | "hours" | "address" | "entry" | "entry_child" | "parking" | "help_desk";
/** `asked`: shows of others with this name. op=mine sends the form again, and it is none of them. */
export type ShowFormState = FormState<ShowField> & { asked?: Twin[] };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(iso: string): boolean {
  if (!DATE_RE.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

function read(form: FormData): { values: Record<ShowField, string>; errors: ShowFormState["errors"]; input: ShowInput; hours: DayHours[] | null } {
  const values = {
    name: text(form, "name"),
    starts_on: text(form, "starts_on"),
    ends_on: text(form, "ends_on"),
    timezone: text(form, "timezone"),
    venue: text(form, "venue"),
    city: text(form, "city"),
    region: text(form, "region"),
    description: text(form, "description"),
    tables: text(form, "tables").replace(/[\s,]/g, ""),
    hours: text(form, "hours"),
    address: text(form, "address"),
    entry: text(form, "entry"),
    entry_child: text(form, "entry_child"),
    parking: text(form, "parking"),
    help_desk: text(form, "help_desk"),
  };
  const hours = readHoursField(values.hours);
  const errors: NonNullable<ShowFormState["errors"]> = {};
  if (!values.name) errors.name = "Enter the show’s name";
  else if (values.name.length > 120) errors.name = "Keep the name under 120 characters";
  if (!values.starts_on) errors.starts_on = "Pick the first day";
  else if (!isRealDate(values.starts_on)) errors.starts_on = "Enter a real date";
  if (values.ends_on && !isRealDate(values.ends_on)) errors.ends_on = "Enter a real date";
  else if (values.ends_on && !errors.starts_on && values.ends_on < values.starts_on) errors.ends_on = "The last day can’t be before the first day";
  if (values.timezone && !isValidTimeZone(values.timezone)) errors.timezone = "Pick a time zone from the list";
  if (values.venue.length > 120) errors.venue = "Keep the venue under 120 characters";
  if (values.city.length > 80) errors.city = "Keep the city under 80 characters";
  if (values.region.length > 40) errors.region = "Keep this under 40 characters";
  if (values.description.length > 1000) errors.description = "Keep the description under 1,000 characters";
  if (values.tables && (!/^\d{1,4}$/.test(values.tables) || Number(values.tables) > MAX_TABLES_IN_HALL)) errors.tables = "Enter a number, like 150";
  if (hours.error) errors.hours = hours.error;
  if (values.address.length > MAX_ADDRESS) errors.address = `Keep the address under ${MAX_ADDRESS} characters`;
  if (values.entry.length > MAX_ENTRY) errors.entry = `Keep this under ${MAX_ENTRY} characters`;
  if (values.entry_child.length > MAX_ENTRY) errors.entry_child = `Keep this under ${MAX_ENTRY} characters`;
  if (values.parking.length > MAX_PARKING) errors.parking = `Keep this under ${MAX_PARKING} characters`;
  if (values.help_desk.length > MAX_HELP_DESK) errors.help_desk = `Keep this under ${MAX_HELP_DESK} characters`;
  return {
    values, errors, input: { ...values, ends_on: values.ends_on || values.starts_on, timezone: values.timezone || undefined, table_count: Number(values.tables) || 0 },
    hours: form.has("hours") ? hours.days : null,
  };
}

export async function createShowAction(_prev: ShowFormState, form: FormData): Promise<ShowFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/signin?next=/shows/new");
  const { values, errors, input, hours } = read(form);
  if (Object.keys(errors ?? {}).length) return { values, errors };
  let show: Show;
  try {
    show = getShow(once(user.id, await tapId(), () => {
      const made = createShow(user.id, input, isMine(form));
      if (hours) setShowHours(user.id, made.id, hours);
      return made.id;
    }))!;
  } catch (e) {
    if (e instanceof SameNameError) return { values, asked: e.shows };
    if (e instanceof ValidationError) return { values, message: e.message };
    throw e;
  }
  revalidatePath("/shows");
  redirect(`/shows/${show.slug}`);
}
/** "No, list mine." */
const isMine = (form: FormData) => form.get("op") === "mine";

/** "Same show, next date." */
export async function repeatShowAction(showId: number, _prev: Said, form: FormData): Promise<Said> {
  const user = await getCurrentUser();
  if (!user) redirect("/signin?next=/shows/new");
  const starts_on = text(form, "starts_on"), name = text(form, "name");
  let show: Show;
  try {
    if (!isRealDate(starts_on)) throw new ValidationError("Pick the date");
    if (name.length > 120) throw new ValidationError("Keep the name under 120 characters");
    show = getShow(once(user.id, await tapId(), () => repeatShow(user.id, showId, starts_on, name, undefined, isMine(form)).id))!;
  } catch (e) {
    if (e instanceof SameNameError) return { error: "Is it one of these?", values: { starts_on, name }, way: { op: "mine", label: "No, list mine", note: `${e.shows.map((s) => `${s.name}, ${formatDateRange(s.starts_on, s.ends_on)}`).join("; ")}. Listed by somebody else.` } };
    if (e instanceof ValidationError || e instanceof NotAllowedError || e instanceof NotFoundError) return { error: e.message, values: { starts_on, name } };
    throw e;
  }
  revalidatePath("/shows");
  redirect(`/shows/${show.slug}`);
}

export async function updateShowAction(showId: number, _prev: ShowFormState, form: FormData): Promise<ShowFormState> {
  const user = await getCurrentUser();
  const existing = getShow(showId);
  if (!existing) return { message: "That show no longer exists." };
  if (!user) redirect(`/signin?next=${encodeURIComponent(`/shows/${existing.slug}/edit`)}`);
  // Only the first day was changed, on a page that could not move the last one along (no script yet): the show stays as long as it was.
  const first = text(form, "starts_on");
  if (text(form, "dates_seen") !== "1" && existing.ends_on > existing.starts_on && text(form, "ends_on") === existing.ends_on && first !== existing.starts_on && isRealDate(first)) {
    form.set("ends_on", movedEnd(existing, first));
  }
  const { values, errors, input, hours } = read(form);
  if (Object.keys(errors ?? {}).length) return { values, errors };
  try {
    updateShow(user.id, showId, input, isMine(form));
    if (hours) setShowHours(user.id, showId, hours);
  } catch (e) {
    if (e instanceof SameNameError) return { values, asked: e.shows };
    if (e instanceof ValidationError || e instanceof NotAllowedError || e instanceof NotFoundError) return { values, message: e.message };
    throw e;
  }
  revalidatePath("/shows");
  revalidatePath(`/shows/${existing.slug}`);
  redirect(`/shows/${existing.slug}`);
}

/** Its organizer takes the show back: deleted while nobody else has a table there, else called off, and on again. "usual": the picture need not say so any more. */
export async function endShowAction(showId: number, what: "delete" | "off" | "on" | "usual", _prev: Said, _form: FormData): Promise<Said> {
  void _form;
  const user = await getCurrentUser();
  if (!user) redirect("/signin?next=/my-shows");
  try {
    if (what === "delete") deleteShow(user.id, Number(showId) || 0);
    else if (what === "off") callOffShow(user.id, Number(showId) || 0);
    else if (what === "usual") usualPicture(user.id, Number(showId) || 0);
    else putShowOn(user.id, Number(showId) || 0);
  } catch (e) {
    if (e instanceof ValidationError || e instanceof NotAllowedError || e instanceof NotFoundError) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  if (what === "delete") redirect("/shows?deleted=1");
  if (what === "usual") return {};
  return { message: what === "off" ? "Called off. Everybody with a table there has been told, and so has everybody who said they are going." : "It is on again, and everybody has been told." };
}
