import type PocketBase from "pocketbase";
import {
  DAY_KEYS,
  SEASONS,
  type Activity,
  type DayKey,
  type GuestbookMessage,
  type GuestbookSubmission,
  type MessageStatus,
  type Season,
  type SpecialEvent,
  type TrackerDataset,
} from "./types";
import { getPocketBase } from "./util";

type TrackerCollection = "tracker_activities" | "tracker_events";
type RawRecord = Record<string, unknown>;

function splitLines(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry ?? "").trim()).filter(Boolean);
  }
  if (typeof value !== "string") return [];
  return value
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function photoNames(record: RawRecord): string[] {
  return Array.isArray(record.photos)
    ? record.photos.filter((item): item is string => typeof item === "string")
    : [];
}

/**
 * Image URLs in display order. `imageOrder` lists "u:<url>" and "f:<index>"
 * (index into the uploaded `photos`); anything it misses is appended.
 */
function buildImageUrls(
  pb: PocketBase,
  collectionName: TrackerCollection,
  record: RawRecord,
): string[] {
  const urls = splitLines(record.images);
  const files = photoNames(record).map((fileName) =>
    pb.files.getURL(
      {
        id: String(record.id ?? ""),
        collectionId: String(record.collectionId ?? ""),
        collectionName,
      },
      fileName,
    ),
  );

  const ordered: string[] = [];
  for (const entry of splitLines(record.imageOrder)) {
    if (entry.startsWith("u:")) ordered.push(entry.slice(2).trim());
    if (entry.startsWith("f:")) {
      const file = files[Number(entry.slice(2))];
      if (file) ordered.push(file);
    }
  }
  return Array.from(new Set([...ordered, ...urls, ...files].filter(Boolean)));
}

/** Name of a file stored on `recordId`, if `url` points at one. */
export function ownFileName(url: string, recordId: string): string | undefined {
  try {
    const segments = new URL(url).pathname.split("/").filter(Boolean);
    const filesIndex = segments.indexOf("files");
    if (filesIndex < 0 || segments[filesIndex + 2] !== recordId) return undefined;
    const fileName = segments[filesIndex + 3];
    return fileName ? decodeURIComponent(fileName) : undefined;
  } catch {
    return undefined;
  }
}

function optionalText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function toActivity(pb: PocketBase, item: RawRecord): Activity {
  const seasons = (Array.isArray(item.seasons) ? item.seasons : []).filter(
    (season): season is Season => SEASONS.includes(season as Season),
  );
  const days = (Array.isArray(item.days) ? item.days : [])
    .map((day) => DAY_KEYS.indexOf(day as DayKey))
    .filter((day) => day >= 0)
    .sort((a, b) => a - b);
  return {
    id: String(item.id ?? ""),
    seasons,
    days,
    startMinute: Number(item.startMinute ?? 0),
    endMinute: Number(item.endMinute ?? 60),
    title: String(item.title ?? ""),
    notes: optionalText(item.notes),
    imageUrls: buildImageUrls(pb, "tracker_activities", item),
  };
}

function toSpecialEvent(pb: PocketBase, item: RawRecord): SpecialEvent {
  const startAt = optionalText(item.startAt)?.trim();
  const rawDate = String(item.date ?? "").slice(0, 10);
  return {
    id: String(item.id ?? ""),
    date: startAt?.slice(0, 10) || rawDate,
    startAt,
    endAt: optionalText(item.endAt)?.trim(),
    allDay: item.allDay === true,
    title: String(item.title ?? ""),
    notes: optionalText(item.notes),
    imageUrls: buildImageUrls(pb, "tracker_events", item),
  };
}

export async function getTrackerDataset(): Promise<TrackerDataset> {
  const pb = getPocketBase();
  try {
    const [slots, events] = await Promise.all([
      pb
        .collection("tracker_activities")
        .getFullList<RawRecord>({ sort: "+startMinute,+title" }),
      pb.collection("tracker_events").getFullList<RawRecord>({ sort: "+startAt" }),
    ]);
    return {
      slots: slots.map((item) => toActivity(pb, item)),
      events: events.map((item) => toSpecialEvent(pb, item)),
    };
  } catch {
    console.error("Failed to fetch tracker dataset from PocketBase.");
    return { slots: [], events: [] };
  }
}

/** One image slot in an editor: an external URL, a stored file or a new upload. */
export type MediaItem =
  | { kind: "url"; url: string }
  | { kind: "file"; file: File };

async function saveTrackerRecord(
  collection: TrackerCollection,
  id: string | undefined,
  fields: Record<string, string | string[]>,
  media: MediaItem[],
): Promise<RawRecord> {
  const pb = getPocketBase();
  const formData = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    // repeated keys are how multipart sends a multi-select
    if (Array.isArray(value)) value.forEach((item) => formData.append(key, item));
    else formData.set(key, value);
  });

  const urls: string[] = [];
  const order: string[] = [];
  const uploads: File[] = [];
  media.forEach((item) => {
    if (item.kind === "url") {
      urls.push(item.url);
      order.push(`u:${item.url}`);
    } else {
      order.push(`f:new:${uploads.push(item.file) - 1}`);
    }
  });

  let kept: string[] = [];
  if (id) {
    const existing = await pb.collection(collection).getOne<RawRecord>(id);
    const stored = photoNames(existing);
    const retained = new Set(
      urls.map((url) => ownFileName(url, id)).filter((name): name is string => !!name),
    );
    stored.filter((name) => !retained.has(name)).forEach((name) => {
      formData.append("photos-", name);
    });
    kept = stored.filter((name) => retained.has(name));
  }

  // Own stored files are referenced by index, not URL, so they keep working
  // if the host changes. New uploads are appended after the kept files.
  const fileIndex = new Map(kept.map((name, index) => [name, index]));
  const imageOrder = order.map((entry) => {
    if (entry.startsWith("f:new:")) {
      return `f:${kept.length + Number(entry.slice(6))}`;
    }
    const name = id ? ownFileName(entry.slice(2), id) : undefined;
    return name !== undefined && fileIndex.has(name) ? `f:${fileIndex.get(name)}` : entry;
  });
  const externalUrls = urls.filter((url) => !(id && ownFileName(url, id)));

  formData.set("images", externalUrls.join("\n"));
  formData.set("imageOrder", imageOrder.join("\n"));
  uploads.forEach((file) => formData.append(id ? "photos+" : "photos", file));

  return id
    ? pb.collection(collection).update<RawRecord>(id, formData)
    : pb.collection(collection).create<RawRecord>(formData);
}

export async function saveActivity(
  activity: Omit<Activity, "id"> & { id?: string },
  media: MediaItem[] = [],
): Promise<Activity> {
  const record = await saveTrackerRecord(
    "tracker_activities",
    activity.id || undefined,
    {
      title: activity.title,
      notes: activity.notes ?? "",
      startMinute: String(activity.startMinute),
      endMinute: String(activity.endMinute),
      seasons: activity.seasons,
      days: activity.days.map((day) => DAY_KEYS[day]),
    },
    media,
  );
  return toActivity(getPocketBase(), record);
}

export async function deleteActivity(id: string): Promise<void> {
  await getPocketBase().collection("tracker_activities").delete(id);
}

export async function saveSpecialEvent(
  event: Omit<SpecialEvent, "id" | "date"> & { id?: string },
  media: MediaItem[] = [],
): Promise<SpecialEvent> {
  const startAt = event.startAt ?? "";
  const record = await saveTrackerRecord(
    "tracker_events",
    event.id || undefined,
    {
      date: startAt.slice(0, 10),
      startAt,
      endAt: event.endAt ?? "",
      allDay: event.allDay ? "true" : "false",
      title: event.title,
      notes: event.notes ?? "",
    },
    media,
  );
  return toSpecialEvent(getPocketBase(), record);
}

export async function deleteSpecialEvent(id: string): Promise<void> {
  await getPocketBase().collection("tracker_events").delete(id);
}

export async function listApprovedMessages(): Promise<GuestbookMessage[]> {
  return listMessages("approved");
}

export async function listMessages(
  status: MessageStatus,
): Promise<GuestbookMessage[]> {
  return getPocketBase()
    .collection("guestbook_messages")
    .getFullList<GuestbookMessage>({
      filter: getPocketBase().filter("status = {:status}", { status }),
      sort: "-createdAt",
    });
}

export async function countMessages(status: MessageStatus): Promise<number> {
  const page = await getPocketBase()
    .collection("guestbook_messages")
    .getList(1, 1, {
      filter: getPocketBase().filter("status = {:status}", { status }),
      skipTotal: false,
    });
  return page.totalItems;
}

export async function submitMessage(
  payload: GuestbookSubmission,
): Promise<GuestbookMessage> {
  const pb = getPocketBase();
  const auth = (pb.authStore.record ?? {}) as Record<string, unknown>;
  const email = typeof auth.email === "string" ? auth.email : "";
  const posterDisplayName =
    (typeof auth.displayName === "string" && auth.displayName.trim()) ||
    (typeof auth.name === "string" && auth.name.trim()) ||
    email;

  return pb.collection("guestbook_messages").create<GuestbookMessage>({
    posterDisplayName,
    authorName: payload.authorName.trim(),
    authorEmail: email,
    text: payload.text.trim(),
    status: "pending",
    createdAt: new Date().toISOString(),
  });
}

export async function moderateMessage(
  id: string,
  status: MessageStatus,
): Promise<void> {
  await getPocketBase().collection("guestbook_messages").update(id, { status });
}

export async function deleteMessage(id: string): Promise<void> {
  await getPocketBase().collection("guestbook_messages").delete(id);
}

/** OAuth providers enabled on the server, e.g. ["github", "discord"]. */
export async function listOAuthProviders(): Promise<string[]> {
  try {
    const methods = await getPocketBase().collection("users").listAuthMethods();
    return methods.oauth2.enabled
      ? methods.oauth2.providers.map((provider) => provider.name)
      : [];
  } catch {
    return [];
  }
}
