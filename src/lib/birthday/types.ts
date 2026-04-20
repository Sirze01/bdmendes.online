export type Season = "spring" | "summer" | "autumn" | "winter";

export interface MediaFields {
  imageUrls?: string[];
  imageOrder?: string[];
}

export interface Activity extends MediaFields {
  id: string;
  season: Season;
  dayOfWeek: number;
  startHour: number;
  endHour: number;
  title: string;
  notes?: string;
}

export interface SpecialEvent extends MediaFields {
  id: string;
  date: string;
  title: string;
  startAt?: string;
  endAt?: string;
  notes?: string;
}

export type ActivitySource = "event" | "activity" | "none";

export interface ResolvedActivity {
  source: ActivitySource;
  title: string;
  photoUrl?: string;
  photoUrls: string[];
  notes?: string;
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
