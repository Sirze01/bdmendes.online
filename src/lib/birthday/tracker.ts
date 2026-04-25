import type {
  ResolvedActivity,
  TrackerDataset,
  Activity,
  Season,
  SpecialEvent,
} from "./types";

const dayNames = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export function getSeason(date: Date): Season {
  const month = date.getMonth();
  if (month >= 2 && month <= 4) return "spring";
  if (month >= 5 && month <= 7) return "summer";
  if (month >= 8 && month <= 10) return "autumn";
  return "winter";
}

export function getDayLabel(day: number): string {
  return dayNames[day] ?? "Unknown";
}

function resolvePhotoUrls(item: {
  imageUrls?: string[];
  photoUrl?: string;
  photoUrls?: string[];
}): string[] {
  const urls: string[] = [];

  if (Array.isArray(item.imageUrls)) {
    item.imageUrls.forEach((url) => {
      if (typeof url === "string" && url.trim()) {
        urls.push(url.trim());
      }
    });
  }

  if (Array.isArray(item.photoUrls)) {
    item.photoUrls.forEach((url) => {
      if (typeof url === "string" && url.trim()) {
        urls.push(url.trim());
      }
    });
  }

  if (item.photoUrl && item.photoUrl.trim()) {
    urls.push(item.photoUrl.trim());
  }

  return Array.from(new Set(urls));
}

function isMatchingEvent(date: Date, event: SpecialEvent): boolean {
  const parseDateTime = (value?: string): Date | null => {
    if (!value) return null;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };

  const startAt = parseDateTime(event.startAt);
  const endAt = parseDateTime(event.endAt);

  if (startAt && endAt) {
    return date >= startAt && date < endAt;
  }

  if (startAt) {
    const startDay = `${startAt.getFullYear()}-${String(startAt.getMonth() + 1).padStart(2, "0")}-${String(startAt.getDate()).padStart(2, "0")}`;
    const currentDay = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    return startDay === currentDay;
  }

  const pad = (value: number) => String(value).padStart(2, "0");
  const dateLabel = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const eventDate = event.date;
  if (!eventDate) return false;
  return eventDate === dateLabel;
}

function isMatchingActivity(
  date: Date,
  season: Season,
  slot: Activity,
): boolean {
  return (
    slot.season === season &&
    slot.dayOfWeek === date.getDay() &&
    date.getHours() >= slot.startHour &&
    date.getHours() < slot.endHour
  );
}

export function resolveActivity(
  date: Date,
  data: TrackerDataset,
): ResolvedActivity {
  const event = data.events
    .filter((item) => isMatchingEvent(date, item))
    .sort((a, b) => {
      const aSortValue = a.startAt ?? `${a.date ?? ""}T00:00`;
      const bSortValue = b.startAt ?? `${b.date ?? ""}T00:00`;
      const aTime = Date.parse(aSortValue);
      const bTime = Date.parse(bSortValue);
      if (Number.isNaN(aTime) && Number.isNaN(bTime)) return 0;
      if (Number.isNaN(aTime)) return 1;
      if (Number.isNaN(bTime)) return -1;
      return bTime - aTime;
    })[0];
  if (event) {
    const photoUrls = resolvePhotoUrls(event);
    return {
      source: "event",
      title: event.title,
      photoUrl: photoUrls[0],
      photoUrls,
      notes: event.notes,
    };
  }

  const season = getSeason(date);
  const slot = data.slots.find((item) =>
    isMatchingActivity(date, season, item),
  );
  if (slot) {
    const photoUrls = resolvePhotoUrls(slot);
    return {
      source: "activity",
      title: slot.title,
      photoUrl: photoUrls[0],
      photoUrls,
      notes: slot.notes,
    };
  }

  return {
    source: "none",
    title: "No routine item configured for this date and time.",
    photoUrl: "",
    photoUrls: [],
  };
}

export function findNextScheduledMoment(
  fromDate: Date,
  data: TrackerDataset,
): Date | null {
  let nextMoment: Date | null = null;

  for (let offset = 0; offset <= 370; offset += 1) {
    const day = new Date(fromDate);
    day.setDate(fromDate.getDate() + offset);
    day.setHours(0, 0, 0, 0);

    const season = getSeason(day);
    const slots = data.slots.filter(
      (slot) => slot.season === season && slot.dayOfWeek === day.getDay(),
    );

    for (const slot of slots) {
      const slotStart = new Date(day);
      slotStart.setHours(slot.startHour, 0, 0, 0);

      if (slotStart <= fromDate) continue;
      if (!nextMoment || slotStart < nextMoment) {
        nextMoment = slotStart;
      }
    }
  }

  const eventStarts = data.events
    .map((event) => {
      if (event.startAt) {
        const parsed = new Date(event.startAt);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
      }

      if (event.date) {
        const parsed = new Date(`${event.date}T00:00:00`);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
      }

      return null;
    })
    .filter((value): value is Date => value instanceof Date && value > fromDate)
    .sort((a, b) => a.getTime() - b.getTime());

  const nextEvent = eventStarts[0] ?? null;
  if (nextEvent && (!nextMoment || nextEvent < nextMoment)) {
    return nextEvent;
  }

  return nextMoment;
}

export function findPreviousScheduledMoment(
  fromDate: Date,
  data: TrackerDataset,
): Date | null {
  let previousMoment: Date | null = null;

  for (let offset = 0; offset <= 370; offset += 1) {
    const day = new Date(fromDate);
    day.setDate(fromDate.getDate() - offset);
    day.setHours(0, 0, 0, 0);

    const season = getSeason(day);
    const slots = data.slots.filter(
      (slot) => slot.season === season && slot.dayOfWeek === day.getDay(),
    );

    for (const slot of slots) {
      const slotEnd = new Date(day);
      slotEnd.setHours(Math.max(slot.startHour, slot.endHour - 1), 59, 0, 0);

      if (slotEnd >= fromDate) continue;
      if (!previousMoment || slotEnd > previousMoment) {
        previousMoment = slotEnd;
      }
    }
  }

  const eventStarts = data.events
    .map((event) => {
      if (event.startAt) {
        const parsed = new Date(event.startAt);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
      }

      if (event.date) {
        const parsed = new Date(`${event.date}T23:59:00`);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
      }

      return null;
    })
    .filter((value): value is Date => value instanceof Date && value < fromDate)
    .sort((a, b) => b.getTime() - a.getTime());

  const previousEvent = eventStarts[0] ?? null;
  if (previousEvent && (!previousMoment || previousEvent > previousMoment)) {
    return previousEvent;
  }

  return previousMoment;
}
