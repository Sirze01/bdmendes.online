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
  const url =
    import.meta.env.PUBLIC_POCKETBASE_URL ||
    (typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:8090");
  return new PocketBase(url);
}

function nextId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

function requirePocketBase(): PocketBase {
  const pb = getPocketBase();
  return pb;
}

function parseImageUrlsField(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((entry) => (typeof entry === "string" ? entry.trim() : ""))
      .filter(Boolean);
  }

  if (typeof value === "string") {
    return value
      .split(/\r?\n|,/)
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  return [];
}

function toUniqueImageUrls(urls: string[]): string[] {
  return Array.from(new Set(urls.map((url) => url.trim()).filter(Boolean)));
}

function parseImageOrderField(value: unknown): string[] {
  if (typeof value !== "string") return [];
  return value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function extractPocketBaseFileName(
  imageUrl: string,
  expectedRecordId: string,
): string | undefined {
  const value = String(imageUrl ?? "").trim();
  if (!value) return undefined;

  try {
    const parsed = new URL(value);
    const segments = parsed.pathname.split("/").filter(Boolean);
    const filesIndex = segments.indexOf("files");
    if (filesIndex < 0) return undefined;

    const recordId = segments[filesIndex + 2];
    const fileName = segments[filesIndex + 3];
    if (!recordId || !fileName) return undefined;
    if (recordId !== expectedRecordId) return undefined;
    return decodeURIComponent(fileName);
  } catch {
    return undefined;
  }
}

function collectRemovedPocketBasePhotos(
  recordId: string,
  existingPhotoNames: string[],
  retainedImageUrls: string[],
): string[] {
  const retained = new Set(
    retainedImageUrls
      .map((url) => extractPocketBaseFileName(url, recordId))
      .filter((name): name is string => Boolean(name)),
  );
  return existingPhotoNames.filter((name) => !retained.has(name));
}

function buildImageUrlsForRecord(
  pb: PocketBase,
  collectionName: "tracker_activities" | "tracker_events",
  record: Record<string, unknown>,
): string[] {
  const urlsFromText = parseImageUrlsField(record.images);
  const urlsFromLegacyText = parseImageUrlsField(record.photoUrls);
  const urlsFromLegacy =
    typeof record.photoUrl === "string" && record.photoUrl.trim()
      ? [record.photoUrl.trim()]
      : [];
  const fileNames = Array.isArray(record.photos)
    ? record.photos.filter((item): item is string => typeof item === "string")
    : [];
  const urlsFromFiles = fileNames.map((fileName) =>
    pb.files.getURL(
      {
        id: String(record.id ?? ""),
        collectionId: String(record.collectionId ?? ""),
        collectionName,
      },
      fileName,
    ),
  );
  const imageOrder =
    parseImageOrderField(record.imageOrder).length > 0
      ? parseImageOrderField(record.imageOrder)
      : parseImageOrderField(record.photoOrder);

  if (imageOrder.length === 0) {
    return toUniqueImageUrls([
      ...urlsFromText,
      ...urlsFromLegacyText,
      ...urlsFromLegacy,
      ...urlsFromFiles,
    ]);
  }

  const ordered: string[] = [];
  imageOrder.forEach((entry) => {
    if (entry.startsWith("u:")) {
      const url = entry.slice(2).trim();
      if (url) ordered.push(url);
      return;
    }
    if (entry.startsWith("f:")) {
      const idx = Number(entry.slice(2));
      if (!Number.isNaN(idx) && urlsFromFiles[idx]) {
        ordered.push(urlsFromFiles[idx]);
      }
    }
  });

  return toUniqueImageUrls([
    ...ordered,
    ...urlsFromText,
    ...urlsFromLegacyText,
    ...urlsFromLegacy,
  ]);
}

function toEventDateLabel(startAt?: string, fallbackDate?: string): string {
  const normalizedStart = String(startAt ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(normalizedStart)) {
    return normalizedStart.slice(0, 10);
  }

  const normalizedFallback = String(fallbackDate ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalizedFallback)) {
    return normalizedFallback;
  }

  return new Date().toISOString().slice(0, 10);
}

function hourRangeToDateTimes(
  dateValue: string,
  startHour: unknown,
  endHour: unknown,
): { startAt?: string; endAt?: string } {
  const normalizedDate = String(dateValue ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)) {
    return { startAt: undefined, endAt: undefined };
  }

  const toHour = (value: unknown): number | undefined => {
    if (typeof value === "number") return value;
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value);
      return Number.isNaN(parsed) ? undefined : parsed;
    }
    return undefined;
  };

  const start = toHour(startHour);
  const end = toHour(endHour);
  const startAt =
    typeof start === "number"
      ? `${normalizedDate}T${String(Math.max(0, Math.min(23, Math.floor(start)))).padStart(2, "0")}:00`
      : undefined;
  const endAt =
    typeof end === "number"
      ? `${normalizedDate}T${String(Math.max(0, Math.min(23, Math.floor(end)))).padStart(2, "0")}:00`
      : undefined;

  return { startAt, endAt };
}

export async function getTrackerDataset(): Promise<TrackerDataset> {
  const pb = requirePocketBase();
  try {
    const slotsRaw = await pb
      .collection("tracker_activities")
      .getFullList<Record<string, unknown>>({
        sort: "+season,+dayOfWeek,+startHour",
      });
    const slots: Activity[] = slotsRaw.map((item) => {
      const imageUrls = buildImageUrlsForRecord(pb, "tracker_activities", item);
      return {
        id: String(item.id ?? ""),
        season: String(item.season ?? "spring") as Activity["season"],
        dayOfWeek: Number(item.dayOfWeek ?? 0),
        startHour: Number(item.startHour ?? 0),
        endHour: Number(item.endHour ?? 1),
        title: String(item.title ?? ""),
        imageUrls,
        imageOrder:
          parseImageOrderField(item.imageOrder).length > 0
            ? parseImageOrderField(item.imageOrder)
            : parseImageOrderField(item.photoOrder),
        notes:
          typeof item.notes === "string" && item.notes.trim()
            ? item.notes
            : undefined,
      };
    });

    const eventsRaw = await pb
      .collection("tracker_events")
      .getFullList<Record<string, unknown>>({
        sort: "+date,+startAt",
      });
    const events: SpecialEvent[] = eventsRaw.map((item) => {
      const imageUrls = buildImageUrlsForRecord(pb, "tracker_events", item);
      const directStartAt =
        typeof item.startAt === "string" && item.startAt.trim()
          ? item.startAt.trim()
          : undefined;
      const directEndAt =
        typeof item.endAt === "string" && item.endAt.trim()
          ? item.endAt.trim()
          : undefined;
      const legacyDateTimes = hourRangeToDateTimes(
        String(item.date ?? ""),
        item.startHour,
        item.endHour,
      );
      const startAt = directStartAt ?? legacyDateTimes.startAt;
      const endAt = directEndAt ?? legacyDateTimes.endAt;
      return {
        id: String(item.id ?? ""),
        date: toEventDateLabel(startAt, String(item.date ?? "")),
        startAt,
        endAt,
        title: String(item.title ?? ""),
        imageUrls,
        imageOrder:
          parseImageOrderField(item.imageOrder).length > 0
            ? parseImageOrderField(item.imageOrder)
            : parseImageOrderField(item.photoOrder),
        notes:
          typeof item.notes === "string" && item.notes.trim()
            ? item.notes
            : undefined,
      };
    });
    return { slots, events };
  } catch {
    console.error("Failed to fetch tracker dataset from PocketBase.");
    return EMPTY_ACTIVITY_DATASET;
  }
}

export async function saveActivity(
  activity: Activity,
  photos: File[] = [],
): Promise<void> {
  const pb = requirePocketBase();
  const formData = new FormData();
  formData.set("season", activity.season);
  formData.set("dayOfWeek", String(activity.dayOfWeek));
  formData.set("startHour", String(activity.startHour));
  formData.set("endHour", String(activity.endHour));
  formData.set("title", activity.title);
  formData.set("images", (activity.imageUrls ?? []).join("\n"));
  formData.set("imageOrder", (activity.imageOrder ?? []).join("\n"));
  formData.set("notes", activity.notes ?? "");
  photos.forEach((photo) => {
    formData.append("photos", photo);
  });
  await pb.collection("tracker_activities").create(formData);
}

export async function updateActivity(
  activity: Activity,
  photos: File[] = [],
): Promise<void> {
  const pb = requirePocketBase();
  if (!activity.id) {
    throw new Error("Activity id is required for updates.");
  }

  const existingRecord = await pb
    .collection("tracker_activities")
    .getOne<Record<string, unknown>>(activity.id);
  const existingPhotoNames = Array.isArray(existingRecord.photos)
    ? existingRecord.photos.filter(
        (item): item is string => typeof item === "string",
      )
    : [];
  const removedPhotos = collectRemovedPocketBasePhotos(
    activity.id,
    existingPhotoNames,
    activity.imageUrls ?? [],
  );

  const formData = new FormData();
  formData.set("season", activity.season);
  formData.set("dayOfWeek", String(activity.dayOfWeek));
  formData.set("startHour", String(activity.startHour));
  formData.set("endHour", String(activity.endHour));
  formData.set("title", activity.title);
  formData.set("images", (activity.imageUrls ?? []).join("\n"));
  formData.set("imageOrder", (activity.imageOrder ?? []).join("\n"));
  formData.set("notes", activity.notes ?? "");
  removedPhotos.forEach((photoName) => {
    formData.append("photos-", photoName);
  });
  photos.forEach((photo) => {
    formData.append("photos+", photo);
  });
  await pb.collection("tracker_activities").update(activity.id, formData);
}

export async function deleteActivity(id: string): Promise<void> {
  const pb = requirePocketBase();
  await pb.collection("tracker_activities").delete(id);
}

export async function saveSpecialEvent(
  event: SpecialEvent,
  photos: File[] = [],
): Promise<void> {
  const date = toEventDateLabel(event.startAt, event.date);

  const pb = requirePocketBase();
  const formData = new FormData();
  formData.set("date", date);
  formData.set("startAt", event.startAt ?? "");
  formData.set("endAt", event.endAt ?? "");
  formData.set("title", event.title);
  formData.set("images", (event.imageUrls ?? []).join("\n"));
  formData.set("imageOrder", (event.imageOrder ?? []).join("\n"));
  formData.set("notes", event.notes ?? "");
  photos.forEach((photo) => {
    formData.append("photos", photo);
  });
  await pb.collection("tracker_events").create(formData);
}

export async function updateSpecialEvent(
  event: SpecialEvent,
  photos: File[] = [],
): Promise<void> {
  const pb = requirePocketBase();
  if (!event.id) {
    throw new Error("Event id is required for updates.");
  }

  const existingRecord = await pb
    .collection("tracker_events")
    .getOne<Record<string, unknown>>(event.id);
  const existingPhotoNames = Array.isArray(existingRecord.photos)
    ? existingRecord.photos.filter(
        (item): item is string => typeof item === "string",
      )
    : [];
  const removedPhotos = collectRemovedPocketBasePhotos(
    event.id,
    existingPhotoNames,
    event.imageUrls ?? [],
  );

  const date = toEventDateLabel(event.startAt, event.date);
  const formData = new FormData();
  formData.set("date", date);
  formData.set("startAt", event.startAt ?? "");
  formData.set("endAt", event.endAt ?? "");
  formData.set("title", event.title);
  formData.set("images", (event.imageUrls ?? []).join("\n"));
  formData.set("imageOrder", (event.imageOrder ?? []).join("\n"));
  formData.set("notes", event.notes ?? "");
  removedPhotos.forEach((photoName) => {
    formData.append("photos-", photoName);
  });
  photos.forEach((photo) => {
    formData.append("photos+", photo);
  });
  await pb.collection("tracker_events").update(event.id, formData);
}

export async function deleteSpecialEvent(id: string): Promise<void> {
  const pb = requirePocketBase();
  await pb.collection("tracker_events").delete(id);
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
  const authRecord = pb.authStore.record as Record<string, unknown> | null;
  const posterDisplayName = authRecord
    ? (typeof authRecord.displayName === "string" &&
        authRecord.displayName.trim()) ||
      (typeof authRecord.name === "string" && authRecord.name.trim()) ||
      (typeof authRecord.username === "string" && authRecord.username.trim()) ||
      email
    : email;

  const record = await pb
    .collection("guestbook_messages")
    .create<GuestbookMessage>({
      posterDisplayName,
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
