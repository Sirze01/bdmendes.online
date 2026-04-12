import type { ResolvedActivity, RoutineDataset, RoutineSlot, Season, SpecialEvent } from "./types";

const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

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
  const dateLabel = date.toISOString().slice(0, 10);
  const createdLabel = event.createdAt?.slice(0, 10) ?? (event as { created?: string }).created?.slice(0, 10);
  const eventDate = event.date ?? createdLabel;
  if (!eventDate) return false;
  return eventDate === dateLabel;
}

function isMatchingSlot(date: Date, season: Season, slot: RoutineSlot): boolean {
  return (
    slot.season === season &&
    slot.dayOfWeek === date.getDay() &&
    date.getHours() >= slot.startHour &&
    date.getHours() < slot.endHour
  );
}

export function resolveActivity(date: Date, data: RoutineDataset): ResolvedActivity {
  const event = data.events
    .filter((item) => isMatchingEvent(date, item))
    .sort((a, b) => {
      const aTime = Date.parse(a.createdAt ?? a.date ?? "");
      const bTime = Date.parse(b.createdAt ?? b.date ?? "");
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
  const slot = data.slots.find((item) => isMatchingSlot(date, season, item));
  if (slot) {
    return {
      source: "slot",
      title: slot.title,
      photoUrl: slot.photoUrl,
      notes: slot.notes,
    };
  }

  return {
    source: "none",
    title: "No routine item configured for this date and time.",
    photoUrl: "",
    notes: "Add a routine slot or special event from the admin panel.",
  };
}
