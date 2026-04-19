export type Season = "spring" | "summer" | "autumn" | "winter";

export interface Activity {
  id: string;
  season: Season;
  dayOfWeek: number;
  startHour: number;
  endHour: number;
  title: string;
  photoUrl: string;
  notes?: string;
}

export interface SpecialEvent {
  id: string;
  date: string;
  title: string;
  startHour?: number;
  endHour?: number;
  photoUrl: string;
  notes?: string;
}

export type ActivitySource = "event" | "activity" | "none";

export interface ResolvedActivity {
  source: ActivitySource;
  title: string;
  photoUrl: string;
  notes?: string;
}

export type MessageStatus = "pending" | "approved" | "rejected";

export interface GuestbookMessage {
  id: string;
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
