import {
  deleteActivity,
  deleteSpecialEvent,
  getTrackerDataset,
  listPendingMessages,
  moderateMessage,
  saveActivity,
  saveSpecialEvent,
  updateActivity,
  updateSpecialEvent,
} from "./store";
import type { Activity, SpecialEvent } from "./types";
import PocketBase from "pocketbase";
import { isAuthenticated } from "./authState";

interface ImageItemManager {
  collect: () => {
    imageUrls: string[];
    imageOrder: string[];
    photos: File[];
  };
  setFromUrls: (urls: string[]) => void;
  reset: () => void;
}

type ImageItem = { kind: "url"; value: string } | { kind: "file"; file: File };

const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function getDayName(dayOfWeek: number): string {
  return DAY_NAMES[dayOfWeek] ?? `Day ${dayOfWeek}`;
}

function getPocketBase(): PocketBase {
  const url =
    import.meta.env.PUBLIC_POCKETBASE_URL ||
    (typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:8090");
  return new PocketBase(url);
}

function hasAdminPermission(pb: PocketBase): boolean {
  if (!isAuthenticated(pb)) return false;

  const authStore = pb.authStore as unknown as {
    model?: Record<string, unknown>;
    record?: Record<string, unknown>;
  };
  const record = authStore.model ?? authStore.record;
  if (!record) return false;

  const role = typeof record.role === "string" ? record.role : "";
  const collectionName =
    typeof record.collectionName === "string" ? record.collectionName : "";

  return role === "admin" || collectionName === "_superusers";
}

function parseNumber(
  value: FormDataEntryValue | null,
  fallback: number,
): number {
  const numeric = Number(value);
  return Number.isNaN(numeric) ? fallback : numeric;
}

function toDateTimeLocalInputValue(value?: string): string {
  if (!value) return "";
  const normalized = value.trim();
  const directMatch = normalized.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
  if (directMatch) return directMatch[0];

  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return "";
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

function parseTimeToHour(
  value: FormDataEntryValue | null,
  fallback: number,
  options?: { allowMidnightAs24?: boolean },
): number {
  const text = String(value ?? "").trim();
  if (!text) return fallback;

  if (options?.allowMidnightAs24 && /^00:0?0?$/.test(text)) {
    return 24;
  }

  const [hoursText] = text.split(":");
  const hours = Number(hoursText);
  if (Number.isNaN(hours)) return fallback;
  return Math.max(0, Math.min(23, hours));
}

function toHourTimeInputValue(hour: number): string {
  const safeHour = Math.max(0, Math.min(24, Math.floor(hour)));
  return `${String(safeHour).padStart(2, "0")}:00`;
}

function formatHourLabel(hour: number): string {
  const safeHour = Math.max(0, Math.min(24, Math.floor(hour)));
  return `${String(safeHour).padStart(2, "0")}:00`;
}

function initializeImageItemManager(
  listRoot: HTMLElement,
  urlInput: HTMLInputElement,
  addUrlButton: HTMLButtonElement,
  fileInput: HTMLInputElement,
): ImageItemManager {
  const items: ImageItem[] = [];

  const escapeHtml = (value: string) =>
    value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const render = () => {
    if (items.length === 0) {
      listRoot.innerHTML =
        "<p class='text-xs text-base-content/60'>No images queued yet.</p>";
      return;
    }

    listRoot.innerHTML = items
      .map((item, index) => {
        const label =
          item.kind === "url"
            ? `URL: ${item.value}`
            : `File: ${item.file.name}`;
        return `
          <div class='flex items-center gap-2 rounded-md border border-base-300 bg-base-100 px-2 py-1.5' data-index='${index}'>
            <p class='min-w-0 flex-1 truncate text-xs text-base-content/80' title='${escapeHtml(label)}'>${escapeHtml(label)}</p>
            <button class='btn btn-xs btn-outline' data-action='up' data-index='${index}' type='button'>Up</button>
            <button class='btn btn-xs btn-outline' data-action='down' data-index='${index}' type='button'>Down</button>
            <button class='btn btn-xs btn-error btn-outline' data-action='remove' data-index='${index}' type='button'>Remove</button>
          </div>
        `;
      })
      .join("");
  };

  const addUrl = () => {
    const url = urlInput.value.trim();
    if (!url) return;
    items.push({ kind: "url", value: url });
    urlInput.value = "";
    render();
  };

  const addFile = (file: File | null) => {
    if (!file || file.size <= 0) return;
    items.push({ kind: "file", file });
    fileInput.value = "";
    render();
  };

  listRoot.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLButtonElement)) return;

    const action = target.dataset.action;
    const index = Number(target.dataset.index);
    if (Number.isNaN(index) || !items[index]) return;

    if (action === "remove") {
      items.splice(index, 1);
      render();
      return;
    }

    if (action === "up" && index > 0) {
      const [item] = items.splice(index, 1);
      items.splice(index - 1, 0, item);
      render();
      return;
    }

    if (action === "down" && index < items.length - 1) {
      const [item] = items.splice(index, 1);
      items.splice(index + 1, 0, item);
      render();
    }
  });

  addUrlButton.addEventListener("click", addUrl);
  urlInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    addUrl();
  });

  fileInput.addEventListener("change", () => {
    addFile(fileInput.files?.[0] ?? null);
  });

  const collect = () => {
    const imageUrls: string[] = [];
    const imageOrder: string[] = [];
    const photos: File[] = [];

    items.forEach((item) => {
      if (item.kind === "url") {
        imageUrls.push(item.value);
        imageOrder.push(`u:${item.value}`);
        return;
      }

      const fileIndex = photos.push(item.file) - 1;
      imageOrder.push(`f:${fileIndex}`);
    });

    return {
      imageUrls,
      imageOrder,
      photos,
    };
  };

  const setFromUrls = (urls: string[]) => {
    items.length = 0;
    urls.forEach((url) => {
      const value = String(url ?? "").trim();
      if (value) items.push({ kind: "url", value });
    });
    render();
  };

  const reset = () => {
    items.length = 0;
    urlInput.value = "";
    fileInput.value = "";
    render();
  };

  reset();
  return { collect, setFromUrls, reset };
}

export async function mountAdmin(root: Element | null): Promise<void> {
  if (!root) return;

  const pb = getPocketBase();
  if (!hasAdminPermission(pb)) {
    window.location.replace("/422");
    return;
  }

  const queue = root.querySelector<HTMLElement>(
    "[data-role='moderation-queue']",
  );
  const queueFeedback = root.querySelector<HTMLElement>(
    "[data-role='moderation-feedback']",
  );
  const slotForm = root.querySelector<HTMLFormElement>(
    "[data-role='slot-form']",
  );
  const eventForm = root.querySelector<HTMLFormElement>(
    "[data-role='event-form']",
  );
  const trackerPreview = root.querySelector<HTMLElement>(
    "[data-role='tracker-preview']",
  );
  const activitiesList = root.querySelector<HTMLElement>(
    "[data-role='activities-list']",
  );
  const activitiesFeedback = root.querySelector<HTMLElement>(
    "[data-role='activities-feedback']",
  );
  const eventsList = root.querySelector<HTMLElement>(
    "[data-role='events-list']",
  );
  const eventsFeedback = root.querySelector<HTMLElement>(
    "[data-role='events-feedback']",
  );
  const slotImageItems = root.querySelector<HTMLElement>(
    "[data-role='slot-image-items']",
  );
  const eventImageItems = root.querySelector<HTMLElement>(
    "[data-role='event-image-items']",
  );
  const slotImageUrlInput = root.querySelector<HTMLInputElement>(
    "[data-role='slot-image-url-input']",
  );
  const slotAddImageUrlButton = root.querySelector<HTMLButtonElement>(
    "[data-role='slot-add-image-url']",
  );
  const slotAddImageFileInput = root.querySelector<HTMLInputElement>(
    "[data-role='slot-add-image-file']",
  );
  const eventImageUrlInput = root.querySelector<HTMLInputElement>(
    "[data-role='event-image-url-input']",
  );
  const eventAddImageUrlButton = root.querySelector<HTMLButtonElement>(
    "[data-role='event-add-image-url']",
  );
  const eventAddImageFileInput = root.querySelector<HTMLInputElement>(
    "[data-role='event-add-image-file']",
  );
  const slotFormTitle = root.querySelector<HTMLElement>(
    "[data-role='slot-form-title']",
  );
  const slotSubmitButton = root.querySelector<HTMLButtonElement>(
    "[data-role='slot-submit']",
  );
  const slotCancelButton = root.querySelector<HTMLButtonElement>(
    "[data-role='slot-cancel']",
  );
  const slotEditingHint = root.querySelector<HTMLElement>(
    "[data-role='slot-editing-hint']",
  );
  const eventFormTitle = root.querySelector<HTMLElement>(
    "[data-role='event-form-title']",
  );
  const eventSubmitButton = root.querySelector<HTMLButtonElement>(
    "[data-role='event-submit']",
  );
  const eventCancelButton = root.querySelector<HTMLButtonElement>(
    "[data-role='event-cancel']",
  );
  const eventEditingHint = root.querySelector<HTMLElement>(
    "[data-role='event-editing-hint']",
  );

  if (
    !queue ||
    !slotForm ||
    !eventForm ||
    !queueFeedback ||
    !trackerPreview ||
    !activitiesList ||
    !activitiesFeedback ||
    !eventsList ||
    !eventsFeedback ||
    !slotImageItems ||
    !eventImageItems ||
    !slotImageUrlInput ||
    !slotAddImageUrlButton ||
    !slotAddImageFileInput ||
    !eventImageUrlInput ||
    !eventAddImageUrlButton ||
    !eventAddImageFileInput ||
    !slotFormTitle ||
    !slotSubmitButton ||
    !slotCancelButton ||
    !slotEditingHint ||
    !eventFormTitle ||
    !eventSubmitButton ||
    !eventCancelButton ||
    !eventEditingHint
  )
    return;

  const slotImageManager = initializeImageItemManager(
    slotImageItems,
    slotImageUrlInput,
    slotAddImageUrlButton,
    slotAddImageFileInput,
  );
  const eventImageManager = initializeImageItemManager(
    eventImageItems,
    eventImageUrlInput,
    eventAddImageUrlButton,
    eventAddImageFileInput,
  );

  const slotIdInput = slotForm.elements.namedItem(
    "id",
  ) as HTMLInputElement | null;
  const slotSeasonInput = slotForm.elements.namedItem(
    "season",
  ) as HTMLSelectElement | null;
  const slotDayInput = slotForm.elements.namedItem(
    "dayOfWeek",
  ) as HTMLInputElement | null;
  const slotStartInput = slotForm.elements.namedItem(
    "startHour",
  ) as HTMLInputElement | null;
  const slotEndInput = slotForm.elements.namedItem(
    "endHour",
  ) as HTMLInputElement | null;
  const slotTitleInput = slotForm.elements.namedItem(
    "title",
  ) as HTMLInputElement | null;
  const slotNotesInput = slotForm.elements.namedItem(
    "notes",
  ) as HTMLTextAreaElement | null;
  const eventDateInput = eventForm.elements.namedItem(
    "startAt",
  ) as HTMLInputElement | null;
  const eventIdInput = eventForm.elements.namedItem(
    "id",
  ) as HTMLInputElement | null;
  const eventEndInput = eventForm.elements.namedItem(
    "endAt",
  ) as HTMLInputElement | null;
  const eventTitleInput = eventForm.elements.namedItem(
    "title",
  ) as HTMLInputElement | null;
  const eventNotesInput = eventForm.elements.namedItem(
    "notes",
  ) as HTMLTextAreaElement | null;

  if (
    !slotIdInput ||
    !slotSeasonInput ||
    !slotDayInput ||
    !slotStartInput ||
    !slotEndInput ||
    !slotTitleInput ||
    !slotNotesInput ||
    !eventDateInput ||
    !eventIdInput ||
    !eventEndInput ||
    !eventTitleInput ||
    !eventNotesInput
  ) {
    return;
  }

  let editingSlotId = "";
  let editingEventId = "";

  const resetSlotFormMode = () => {
    editingSlotId = "";
    slotIdInput.value = "";
    slotFormTitle.textContent = "Add routine slot";
    slotSubmitButton.textContent = "Add slot";
    slotCancelButton.classList.add("hidden");
    slotEditingHint.textContent = "";
    slotEditingHint.classList.add("hidden");
    slotImageManager.reset();
    slotStartInput.value = "09:00";
    slotEndInput.value = "10:00";
    void renderActivitiesList();
  };

  const beginSlotEdit = (slot: Activity) => {
    editingSlotId = slot.id;
    slotIdInput.value = slot.id;
    slotSeasonInput.value = slot.season;
    slotDayInput.value = String(slot.dayOfWeek);
    slotStartInput.value = toHourTimeInputValue(slot.startHour);
    slotEndInput.value = toHourTimeInputValue(slot.endHour);
    slotTitleInput.value = slot.title;
    slotImageManager.setFromUrls(slot.imageUrls ?? []);
    slotNotesInput.value = slot.notes || "";
    slotFormTitle.textContent = "Edit activity slot";
    slotSubmitButton.textContent = "Save changes";
    slotCancelButton.classList.remove("hidden");
    slotEditingHint.textContent = `Editing "${slot.title}". Save changes or cancel to return to add mode.`;
    slotEditingHint.classList.remove("hidden");
    activitiesFeedback.textContent = `Editing: ${slot.title}`;
    slotForm.scrollIntoView({ behavior: "smooth", block: "start" });
    slotTitleInput.focus();
    void renderActivitiesList();
  };

  const resetEventFormMode = () => {
    editingEventId = "";
    eventIdInput.value = "";
    eventFormTitle.textContent = "Add special event";
    eventSubmitButton.textContent = "Add event";
    eventCancelButton.classList.add("hidden");
    eventEditingHint.textContent = "";
    eventEditingHint.classList.add("hidden");
    eventImageManager.reset();
    void renderEventsList();
  };

  const beginEventEdit = (item: SpecialEvent) => {
    editingEventId = item.id;
    eventIdInput.value = item.id;
    eventFormTitle.textContent = "Edit special event";
    eventSubmitButton.textContent = "Save changes";
    eventCancelButton.classList.remove("hidden");
    eventDateInput.value = toDateTimeLocalInputValue(item.startAt);
    eventEndInput.value = toDateTimeLocalInputValue(item.endAt);
    eventTitleInput.value = item.title;
    eventNotesInput.value = item.notes || "";
    eventImageManager.setFromUrls(item.imageUrls ?? []);
    eventEditingHint.textContent = `Editing "${item.title}". Save changes or cancel to return to add mode.`;
    eventEditingHint.classList.remove("hidden");
    eventsFeedback.textContent = `Editing: ${item.title}`;
    eventForm.scrollIntoView({ behavior: "smooth", block: "start" });
    eventTitleInput.focus();
    void renderEventsList();
  };

  const renderRoutinePreview = async () => {
    const data = await getTrackerDataset();
    trackerPreview.innerHTML = `Slots: ${data.slots.length} · Events: ${data.events.length}`;
  };

  const renderActivitiesList = async () => {
    const data = await getTrackerDataset();
    if (data.slots.length === 0) {
      activitiesList.innerHTML =
        "<p class='text-sm text-base-content/70'>No activities configured.</p>";
      return;
    }

    activitiesList.innerHTML = data.slots
      .map((slot) => {
        const isEditing = slot.id === editingSlotId;
        return `
          <article class='card bg-base-100 border border-base-300 ${isEditing ? "ring-2 ring-primary/40" : ""}' data-activity-id='${slot.id}'>
            <div class='card-body p-3'>
              <div class='flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between'>
                <div class='min-w-0'>
                  <p class='font-medium'>${slot.title}</p>
                  <p class='text-sm text-base-content/70 capitalize'>${slot.season} · ${getDayName(slot.dayOfWeek)} · ${formatHourLabel(slot.startHour)}-${formatHourLabel(slot.endHour)}</p>
                  <p class='text-xs text-base-content/60'>${slot.imageUrls?.length ?? 0} photos</p>
                </div>
                <div class='flex flex-wrap justify-end gap-2 shrink-0'>
                  <button class='btn btn-sm btn-outline' data-action='edit-activity' data-id='${slot.id}'>Edit</button>
                  <button class='btn btn-sm btn-error btn-outline' data-action='delete-activity' data-id='${slot.id}'>Delete</button>
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    activitiesList
      .querySelectorAll<HTMLButtonElement>("button[data-action]")
      .forEach((button) => {
        button.addEventListener("click", () => {
          const action = button.dataset.action;
          const id = button.dataset.id;
          if (!id) return;

          if (action === "edit-activity") {
            const slot = data.slots.find((item) => item.id === id);
            if (!slot) return;
            beginSlotEdit(slot);
            return;
          }

          if (action === "delete-activity") {
            if (!window.confirm("Delete this activity?")) return;
            void deleteActivity(id)
              .then(async () => {
                activitiesFeedback.textContent = "Activity deleted.";
                await renderRoutinePreview();
                await renderActivitiesList();
              })
              .catch((error) => {
                activitiesFeedback.textContent = `Failed to delete activity: ${(error as Error).message}`;
              });
          }
        });
      });
  };

  const renderEventsList = async () => {
    const data = await getTrackerDataset();
    if (data.events.length === 0) {
      eventsList.innerHTML =
        "<p class='text-sm text-base-content/70'>No events configured.</p>";
      return;
    }

    eventsList.innerHTML = data.events
      .map((event) => {
        const isEditing = event.id === editingEventId;
        return `
          <article class='card bg-base-100 border border-base-300 ${isEditing ? "ring-2 ring-primary/40" : ""}' data-event-id='${event.id}'>
            <div class='card-body p-3'>
              <div class='flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between'>
                <div class='min-w-0'>
                  <p class='font-medium'>${event.title}</p>
                  <p class='text-sm text-base-content/70'>${event.startAt ? new Date(event.startAt).toLocaleString() : event.date}${event.endAt ? ` → ${new Date(event.endAt).toLocaleString()}` : ""}</p>
                  <p class='text-xs text-base-content/60'>${event.imageUrls?.length ?? 0} photos</p>
                </div>
                <div class='flex flex-wrap justify-end gap-2 shrink-0'>
                  <button class='btn btn-sm btn-outline' data-action='edit-event' data-id='${event.id}'>Edit</button>
                  <button class='btn btn-sm btn-error btn-outline' data-action='delete-event' data-id='${event.id}'>Delete</button>
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    eventsList
      .querySelectorAll<HTMLButtonElement>("button[data-action]")
      .forEach((button) => {
        button.addEventListener("click", () => {
          const action = button.dataset.action;
          const id = button.dataset.id;
          if (!id) return;
          if (action === "edit-event") {
            const eventItem = data.events.find((item) => item.id === id);
            if (!eventItem) return;
            beginEventEdit(eventItem);
            return;
          }
          if (action !== "delete-event") return;
          if (!window.confirm("Delete this event?")) return;

          void deleteSpecialEvent(id)
            .then(async () => {
              eventsFeedback.textContent = "Event deleted.";
              await renderRoutinePreview();
              await renderEventsList();
            })
            .catch((error) => {
              eventsFeedback.textContent = `Failed to delete event: ${(error as Error).message}`;
            });
        });
      });
  };

  const renderQueue = async () => {
    const pending = await listPendingMessages();
    if (pending.length === 0) {
      queue.innerHTML =
        "<p class='text-sm text-base-content/70'>No pending messages.</p>";
      return;
    }

    queue.innerHTML = pending
      .map(
        (message) => `
          <article class='card bg-base-200 border border-base-300'>
            <div class='card-body p-4'>
              <div class='flex items-center justify-between gap-3'>
                <div class='space-y-1'>
                  <p class='font-semibold'>${message.posterDisplayName ?? message.authorEmail ?? "Authenticated user"}</p>
                  <p class='text-xs text-base-content/70'>Posted as: ${message.authorName}</p>
                  <p class='text-xs text-base-content/60'>Email: ${message.authorEmail ?? "Not available"}</p>
                </div>
                <span class='text-xs text-base-content/60'>${new Date(message.createdAt).toLocaleString()}</span>
              </div>
              <p class='text-sm'>${message.text}</p>
              <div class='flex gap-2'>
                <button class='btn btn-sm btn-success' data-action='approve' data-id='${message.id}'>Approve</button>
                <button class='btn btn-sm btn-error' data-action='reject' data-id='${message.id}'>Reject</button>
              </div>
            </div>
          </article>
        `,
      )
      .join("");

    queue
      .querySelectorAll<HTMLButtonElement>("button[data-action]")
      .forEach((button) => {
        button.addEventListener("click", async () => {
          const id = button.dataset.id;
          const action = button.dataset.action;
          if (!id || !action) return;

          await moderateMessage(
            id,
            action === "approve" ? "approved" : "rejected",
          );
          queueFeedback.textContent = `Message ${action}d.`;
          await renderQueue();
        });
      });
  };

  slotForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const formData = new FormData(slotForm);
      const slotId = String(formData.get("id") ?? "").trim();

      const activity: Activity = {
        id: slotId,
        season: String(formData.get("season")) as Activity["season"],
        dayOfWeek: parseNumber(formData.get("dayOfWeek"), 1),
        startHour: parseTimeToHour(formData.get("startHour"), 9),
        endHour: parseTimeToHour(formData.get("endHour"), 10, {
          allowMidnightAs24: true,
        }),
        title: String(formData.get("title") ?? "").trim(),
        notes: String(formData.get("notes") ?? "").trim() || undefined,
      };
      if (activity.endHour <= activity.startHour) {
        throw new Error("End time must be after start time.");
      }
      const slotMedia = slotImageManager.collect();
      activity.imageUrls = slotMedia.imageUrls;
      activity.imageOrder = slotMedia.imageOrder;

      if (slotId) {
        await updateActivity(activity, slotMedia.photos);
        activitiesFeedback.textContent = "Activity updated.";
      } else {
        await saveActivity(activity, slotMedia.photos);
        activitiesFeedback.textContent = "Activity added.";
      }

      slotForm.reset();
      resetSlotFormMode();
      await renderRoutinePreview();
      await renderActivitiesList();
      await renderEventsList();
    } catch (error) {
      activitiesFeedback.textContent = `Failed to save activity: ${(error as Error).message}`;
    }
  });

  slotCancelButton.addEventListener("click", () => {
    slotForm.reset();
    resetSlotFormMode();
    activitiesFeedback.textContent = "Edit canceled.";
  });

  eventForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const formData = new FormData(eventForm);
      const eventId = String(formData.get("id") ?? "").trim();
      const eventMedia = eventImageManager.collect();
      const startAt = String(formData.get("startAt") ?? "").trim();
      const endAt = String(formData.get("endAt") ?? "").trim();
      if (!startAt) {
        throw new Error("Start datetime is required.");
      }
      if (endAt && endAt <= startAt) {
        throw new Error("End datetime must be after start datetime.");
      }

      const item: SpecialEvent = {
        id: eventId,
        date: startAt.slice(0, 10),
        startAt,
        endAt: endAt || undefined,
        title: String(formData.get("title") ?? "").trim(),
        imageUrls: eventMedia.imageUrls,
        imageOrder: eventMedia.imageOrder,
        notes: String(formData.get("notes") ?? "").trim() || undefined,
      };

      if (eventId) {
        await updateSpecialEvent(item, eventMedia.photos);
        eventsFeedback.textContent = "Event updated.";
      } else {
        await saveSpecialEvent(item, eventMedia.photos);
        eventsFeedback.textContent = "Event added.";
      }
      eventForm.reset();
      resetEventFormMode();
      await renderRoutinePreview();
      await renderEventsList();
    } catch (error) {
      eventsFeedback.textContent = `Failed to save event: ${(error as Error).message}`;
    }
  });

  eventCancelButton.addEventListener("click", () => {
    eventForm.reset();
    resetEventFormMode();
    eventsFeedback.textContent = "Edit canceled.";
  });

  eventDateInput.value = toDateTimeLocalInputValue(new Date().toISOString());
  if (!slotStartInput.value) slotStartInput.value = "09:00";
  if (!slotEndInput.value) slotEndInput.value = "10:00";
  await renderRoutinePreview();
  await renderActivitiesList();
  await renderEventsList();
  await renderQueue();
}
