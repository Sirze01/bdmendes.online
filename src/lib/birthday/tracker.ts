import type {
  Activity,
  ResolvedActivity,
  Season,
  SpecialEvent,
  TrackerDataset,
} from "./types";
import { addDays, DAY_NAMES, minuteOfDay, parseLocal } from "./util";

export function getSeason(date: Date): Season {
  const month = date.getMonth();
  if (month >= 2 && month <= 4) return "spring";
  if (month >= 5 && month <= 7) return "summer";
  if (month >= 8 && month <= 10) return "autumn";
  return "winter";
}

export function getDayLabel(day: number): string {
  return DAY_NAMES[day] ?? "Unknown";
}

function startOfDay(date: Date): Date {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  return day;
}

function atMinute(day: Date, minute: number): Date {
  const result = startOfDay(day);
  result.setMinutes(minute);
  return result;
}

/**
 * When an event is in effect: [start, end). All-day events and events
 * without an end time last until the end of their (last) day.
 */
export function eventRange(event: SpecialEvent): { start: Date; end: Date } | null {
  const start = parseLocal(event.startAt) ?? parseLocal(event.date);
  if (!start) return null;
  const end = parseLocal(event.endAt);
  if (end && end > start) return { start, end };
  return { start, end: addDays(startOfDay(start), 1) };
}

/** Routines that apply on the given calendar day. */
export function routinesOn(day: Date, slots: Activity[]): Activity[] {
  const season = getSeason(day);
  const weekday = day.getDay();
  return slots.filter(
    (slot) => slot.seasons.includes(season) && slot.days.includes(weekday),
  );
}

function photoUrls(item: { imageUrls?: string[] }): string[] {
  return Array.from(
    new Set((item.imageUrls ?? []).map((url) => url.trim()).filter(Boolean)),
  );
}

export function resolveActivity(
  date: Date,
  data: TrackerDataset,
): ResolvedActivity {
  // the most recently started event wins
  const event = data.events
    .map((item) => ({ item, range: eventRange(item) }))
    .filter(
      (entry): entry is { item: SpecialEvent; range: { start: Date; end: Date } } =>
        !!entry.range && entry.range.start <= date && date < entry.range.end,
    )
    .sort((a, b) => b.range.start.getTime() - a.range.start.getTime())[0];
  if (event) {
    return {
      source: "event",
      title: event.item.title,
      photoUrls: photoUrls(event.item),
      notes: event.item.notes,
      startsAt: event.range.start,
      endsAt: event.range.end,
    };
  }

  // if routines overlap, the shortest (most specific) one wins
  const minute = minuteOfDay(date);
  const slot = routinesOn(date, data.slots)
    .filter((item) => item.startMinute <= minute && minute < item.endMinute)
    .sort(
      (a, b) =>
        a.endMinute - a.startMinute - (b.endMinute - b.startMinute) ||
        b.startMinute - a.startMinute,
    )[0];
  if (slot) {
    return {
      source: "activity",
      title: slot.title,
      photoUrls: photoUrls(slot),
      notes: slot.notes,
      startsAt: atMinute(date, slot.startMinute),
      endsAt: atMinute(date, slot.endMinute),
    };
  }

  return {
    source: "none",
    title: "Nothing planned. Probably being online somewhere.",
    photoUrls: [],
  };
}

/** Every moment on `day` where what he is doing may change, sorted. */
function boundariesOn(day: Date, data: TrackerDataset): number[] {
  const dayStart = startOfDay(day).getTime();
  const dayEnd = addDays(startOfDay(day), 1).getTime();
  const moments = new Set<number>();
  routinesOn(day, data.slots).forEach((slot) => {
    moments.add(atMinute(day, slot.startMinute).getTime());
    if (slot.endMinute < 1440) moments.add(atMinute(day, slot.endMinute).getTime());
  });
  data.events.forEach((event) => {
    const range = eventRange(event);
    if (!range) return;
    [range.start.getTime(), range.end.getTime()].forEach((time) => {
      if (time >= dayStart && time < dayEnd) moments.add(time);
    });
  });
  return Array.from(moments).sort((a, b) => a - b);
}

const SEARCH_DAYS = 370;

function nextBoundary(from: Date, data: TrackerDataset): Date | null {
  for (let offset = 0; offset <= SEARCH_DAYS; offset += 1) {
    const found = boundariesOn(addDays(from, offset), data).find(
      (time) => time > from.getTime(),
    );
    if (found !== undefined) return new Date(found);
  }
  return null;
}

function previousBoundary(
  from: Date,
  data: TrackerDataset,
  inclusive: boolean,
): Date | null {
  for (let offset = 0; offset <= SEARCH_DAYS; offset += 1) {
    const found = boundariesOn(addDays(from, -offset), data)
      .reverse()
      .find((time) => (inclusive ? time <= from.getTime() : time < from.getTime()));
    if (found !== undefined) return new Date(found);
  }
  return null;
}

function itemKey(date: Date, data: TrackerDataset): string {
  const item = resolveActivity(date, data);
  return `${item.source}|${item.title}|${item.startsAt?.getTime() ?? ""}`;
}

const MAX_STEPS = 5000;

/** When the item shown at `at` started (it may be hidden behind an event). */
function startOfItem(at: Date, data: TrackerDataset): Date | null {
  const key = itemKey(at, data);
  let cursor = at;
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const boundary = previousBoundary(cursor, data, true);
    if (!boundary) return null;
    const justBefore = new Date(boundary.getTime() - 1);
    if (itemKey(justBefore, data) !== key) return boundary;
    cursor = justBefore;
  }
  return null;
}

/** Start of whatever is shown after the item shown at `from`. */
export function findNextScheduledMoment(
  from: Date,
  data: TrackerDataset,
): Date | null {
  const key = itemKey(from, data);
  let cursor: Date | null = from;
  for (let step = 0; step < MAX_STEPS && cursor; step += 1) {
    cursor = nextBoundary(cursor, data);
    if (cursor && itemKey(cursor, data) !== key) return cursor;
  }
  return null;
}

/** Start of the item shown before the one shown at `from`. */
export function findPreviousScheduledMoment(
  from: Date,
  data: TrackerDataset,
): Date | null {
  const currentStart = startOfItem(from, data);
  return currentStart ? startOfItem(new Date(currentStart.getTime() - 1), data) : null;
}
