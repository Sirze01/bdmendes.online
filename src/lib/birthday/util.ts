import PocketBase from "pocketbase";
import type { Season } from "./types";

let client: PocketBase | null = null;

/**
 * One PocketBase client per page, so every component shares the same auth
 * store (logging in on one panel immediately updates the sidebar, etc.).
 */
export function getPocketBase(): PocketBase {
  if (client) return client;
  const url =
    import.meta.env.PUBLIC_POCKETBASE_URL ||
    (typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:8090");
  client = new PocketBase(url);
  client.autoCancellation(false);
  return client;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Monday-first order of Date#getDay() values. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export const SEASON_LABELS: Record<Season, string> = {
  spring: "Spring",
  summer: "Summer",
  autumn: "Autumn",
  winter: "Winter",
};

export const SEASON_ICONS: Record<Season, string> = {
  spring: "🌸",
  summer: "☀️",
  autumn: "🍂",
  winter: "❄️",
};

const pad = (value: number) => String(value).padStart(2, "0");

/** 0..1440 → "HH:MM" (1440 renders as "24:00"). */
export function minutesToLabel(minutes: number): string {
  const safe = Math.max(0, Math.min(1440, Math.round(minutes)));
  return `${pad(Math.floor(safe / 60))}:${pad(safe % 60)}`;
}

/** "HH:MM" → minutes, or null. */
export function labelToMinutes(value: string): number | null {
  const match = String(value ?? "")
    .trim()
    .match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 24 || minutes > 59 || (hours === 24 && minutes > 0)) return null;
  return hours * 60 + minutes;
}

export function minuteOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

export function toLocalDateValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function toLocalTimeValue(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function toLocalDateTimeValue(date: Date): string {
  return `${toLocalDateValue(date)}T${toLocalTimeValue(date)}`;
}

/** Parses "YYYY-MM-DD", "YYYY-MM-DDTHH:MM" or any Date-parsable string as local time. */
export function parseLocal(value?: string): Date | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const dateOnly = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/** "Mon–Fri", "Weekends", "Every day", "Mon, Wed, Fri". */
export function describeDays(days: number[]): string {
  const set = new Set(days);
  if (set.size === 7) return "Every day";
  if (set.size === 0) return "No days";
  const ordered = WEEK_ORDER.filter((day) => set.has(day));
  if (set.size === 2 && set.has(0) && set.has(6)) return "Weekends";
  if (set.size === 5 && !set.has(0) && !set.has(6)) return "Weekdays";
  // contiguous Monday-first run of 3+ days
  const positions = ordered.map((day) => WEEK_ORDER.indexOf(day));
  const contiguous = positions.every((p, i) => i === 0 || p === positions[i - 1] + 1);
  if (contiguous && ordered.length >= 3) {
    return `${DAY_SHORT[ordered[0]]}–${DAY_SHORT[ordered[ordered.length - 1]]}`;
  }
  return ordered.map((day) => DAY_SHORT[day]).join(", ");
}

export function describeSeasons(seasons: Season[]): string {
  if (seasons.length === 4) return "All year";
  return seasons.map((season) => SEASON_LABELS[season]).join(", ");
}

export function formatDayMonth(date: Date): string {
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function formatDateTime(date: Date): string {
  return date.toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
