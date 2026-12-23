"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { MAX_TABLES_IN_HALL, NotAllowedError, NotFoundError, ValidationError, createShow, getShow, setShowHours, updateShow, type ShowInput } from "@/lib/data";
import { isValidTimeZone } from "@/lib/format";
import { readHoursField, type DayHours } from "@/lib/hours";
import type { Show } from "@/lib/types";
import { text, type FormState } from "../_lib/form";

export type ShowField = "name" | "starts_on" | "ends_on" | "timezone" | "venue" | "city" | "region" | "description" | "tables" | "hours";
export type ShowFormState = FormState<ShowField>;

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
    show = createShow(user.id, input);
    if (hours) setShowHours(user.id, show.id, hours);
  } catch (e) {
    if (e instanceof ValidationError) return { values, message: e.message };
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
  const { values, errors, input, hours } = read(form);
  if (Object.keys(errors ?? {}).length) return { values, errors };
  try {
    updateShow(user.id, showId, input);
    if (hours) setShowHours(user.id, showId, hours);
  } catch (e) {
    if (e instanceof ValidationError || e instanceof NotAllowedError || e instanceof NotFoundError) return { values, message: e.message };
    throw e;
  }
  revalidatePath("/shows");
  revalidatePath(`/shows/${existing.slug}`);
  redirect(`/shows/${existing.slug}`);
}
