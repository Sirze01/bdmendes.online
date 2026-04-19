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

function isMatchingEvent(date: Date, event: SpecialEvent): boolean {
  let dateLabel: string;
  try {
    dateLabel = date.toISOString().slice(0, 10);
  } catch {
    return false;
  }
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
      const aTime = Date.parse(a.date ?? "");
      const bTime = Date.parse(b.date ?? "");
      if (Number.isNaN(aTime) && Number.isNaN(bTime)) return 0;
      if (Number.isNaN(aTime)) return 1;
      if (Number.isNaN(bTime)) return -1;
      return bTime - aTime;
    })[0];
  if (event) {
    return {
      source: "event",
      title: event.title,
      photoUrl: event.photoUrl,
      notes: event.notes,
    };
  }

  const season = getSeason(date);
  const slot = data.slots.find((item) =>
    isMatchingActivity(date, season, item),
  );
  if (slot) {
    return {
      source: "activity",
      title: slot.title,
      photoUrl: slot.photoUrl,
      notes: slot.notes,
    };
  }

  return {
    source: "none",
    title: "No routine item configured for this date and time.",
    photoUrl: "",
  };
}
