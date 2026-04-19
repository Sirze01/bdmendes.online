import PocketBase from "pocketbase";
import type {
  GuestbookMessage,
  GuestbookSubmission,
  MessageStatus,
  TrackerDataset,
  SpecialEvent,
  Activity,
} from "./types";

const EMPTY_ACTIVITY_DATASET: TrackerDataset = { slots: [], events: [] };

function getPocketBase(): PocketBase {
  const url = import.meta.env.PUBLIC_POCKETBASE_URL || "http://127.0.0.1:8090";
  return new PocketBase(url);
}

function nextId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

function requirePocketBase(): PocketBase {
  const pb = getPocketBase();
  return pb;
}

export async function getTrackerDataset(): Promise<TrackerDataset> {
  const pb = requirePocketBase();
  try {
    const slots = await pb
      .collection("tracker_activities")
      .getFullList<Activity>({
        sort: "+season,+dayOfWeek,+startHour",
      });
    const eventsRaw = await pb
      .collection("tracker_events")
      .getFullList<SpecialEvent>({
        sort: "+date,+startHour",
      });
    const events: SpecialEvent[] = eventsRaw.map((item) => ({
      ...item,
    }));
    return { slots, events };
  } catch {
    console.error("Failed to fetch tracker dataset from PocketBase.");
    return EMPTY_ACTIVITY_DATASET;
  }
}

export async function saveActivity(activity: Activity): Promise<void> {
  const pb = requirePocketBase();
  await pb.collection("tracker_activities").create({
    season: activity.season,
    dayOfWeek: activity.dayOfWeek,
    startHour: activity.startHour,
    endHour: activity.endHour,
    title: activity.title,
    photoUrl: activity.photoUrl,
    notes: activity.notes,
  });
}

export async function saveSpecialEvent(event: SpecialEvent): Promise<void> {
  const now = new Date();
  const date = event.date ? event.date : now.toISOString().slice(0, 10);

  const pb = requirePocketBase();
  await pb.collection("tracker  _events").create({
    date,
    title: event.title,
    photoUrl: event.photoUrl,
    notes: event.notes,
  });
}

export async function listApprovedMessages(): Promise<GuestbookMessage[]> {
  const pb = getPocketBase();
  const records = await pb
    .collection("guestbook_messages")
    .getFullList<GuestbookMessage>({
      filter: "status='approved'",
      sort: "-createdAt",
    });
  return records;
}

export async function submitMessage(
  payload: GuestbookSubmission,
  forceStatus: MessageStatus = "pending",
): Promise<GuestbookMessage> {
  const pb = requirePocketBase();
  const message: GuestbookMessage = {
    id: nextId("msg"),
    authorName: payload.authorName.trim(),
    text: payload.text.trim(),
    status: forceStatus,
    createdAt: new Date().toISOString(),
  };

  const email = pb.authStore.record?.email
    ? String(pb.authStore.record.email)
    : "";
  const record = await pb
    .collection("guestbook_messages")
    .create<GuestbookMessage>({
      authorName: message.authorName,
      authorEmail: email,
      text: message.text,
      status: message.status,
      createdAt: message.createdAt,
    });
  return record;
}

export async function listPendingMessages(): Promise<GuestbookMessage[]> {
  const pb = getPocketBase();
  return pb.collection("guestbook_messages").getFullList<GuestbookMessage>({
    filter: "status='pending'",
    sort: "-createdAt",
  });
}

export async function moderateMessage(
  id: string,
  status: Exclude<MessageStatus, "pending">,
): Promise<void> {
  const pb = requirePocketBase();
  await pb.collection("guestbook_messages").update(id, { status });
}
