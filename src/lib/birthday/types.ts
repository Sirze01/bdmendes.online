export type Season = "spring" | "summer" | "autumn" | "winter";

export const SEASONS: Season[] = ["spring", "summer", "autumn", "winter"];

/** Day keys as stored in PocketBase, indexed like Date#getDay(). */
export const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type DayKey = (typeof DAY_KEYS)[number];

export interface MediaFields {
  imageUrls?: string[];
  imageOrder?: string[];
}

/** A recurring block of Bruno's week. */
export interface Activity extends MediaFields {
  id: string;
  seasons: Season[];
  /** 0 = Sunday … 6 = Saturday */
  days: number[];
  /** Minutes since 00:00. */
  startMinute: number;
  /** Minutes since 00:00, exclusive, at most 1440. */
  endMinute: number;
  title: string;
  notes?: string;
}

export interface SpecialEvent extends MediaFields {
  id: string;
  date: string;
  title: string;
  /** Local date-time, "YYYY-MM-DDTHH:MM". */
  startAt?: string;
  /** Local date-time, exclusive. */
  endAt?: string;
  allDay?: boolean;
  notes?: string;
}

export type ActivitySource = "event" | "activity" | "none";

export interface ResolvedActivity {
  source: ActivitySource;
  title: string;
  photoUrls: string[];
  notes?: string;
  /** When the resolved item started and ends, if known. */
  startsAt?: Date;
  endsAt?: Date;
}

export type MessageStatus = "pending" | "approved" | "rejected";

export interface GuestbookMessage {
  id: string;
  posterDisplayName?: string;
  authorEmail?: string;
  authorName: string;
  text: string;
  createdAt: string;
  status: MessageStatus;
}

export interface GuestbookSubmission {
  authorName: string;
  text: string;
}

export interface TrackerDataset {
  slots: Activity[];
  events: SpecialEvent[];
}
