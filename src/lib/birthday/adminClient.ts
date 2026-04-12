import { getRoutineDataset, listPendingMessages, moderateMessage, saveRoutineSlot, saveSpecialEvent } from "./store";
import type { RoutineSlot, SpecialEvent } from "./types";

function parseNumber(value: FormDataEntryValue | null, fallback: number): number {
  const numeric = Number(value);
  return Number.isNaN(numeric) ? fallback : numeric;
}

export async function mountAdmin(root: Element | null): Promise<void> {
  if (!root) return;

  const queue = root.querySelector<HTMLElement>("[data-role='moderation-queue']");
  const queueFeedback = root.querySelector<HTMLElement>("[data-role='moderation-feedback']");
  const slotForm = root.querySelector<HTMLFormElement>("[data-role='slot-form']");
  const eventForm = root.querySelector<HTMLFormElement>("[data-role='event-form']");
  const routinePreview = root.querySelector<HTMLElement>("[data-role='routine-preview']");

  if (!queue || !slotForm || !eventForm || !queueFeedback || !routinePreview) return;

  const renderRoutinePreview = async () => {
    const data = await getRoutineDataset();
    routinePreview.innerHTML = `Slots: ${data.slots.length} · Events: ${data.events.length}`;
  };

  const renderQueue = async () => {
    const pending = await listPendingMessages();
    if (pending.length === 0) {
      queue.innerHTML = "<p class='text-sm text-base-content/70'>No pending messages.</p>";
      return;
    }

    queue.innerHTML = pending
      .map(
        (message) => `
          <article class='card bg-base-200 border border-base-300'>
            <div class='card-body p-4'>
              <div class='flex items-center justify-between gap-3'>
                <strong>${message.authorName}</strong>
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

    queue.querySelectorAll<HTMLButtonElement>("button[data-action]").forEach((button) => {
      button.addEventListener("click", async () => {
        const id = button.dataset.id;
        const action = button.dataset.action;
        if (!id || !action) return;

        await moderateMessage(id, action === "approve" ? "approved" : "rejected");
        queueFeedback.textContent = `Message ${action}d.`;
        await renderQueue();
      });
    });
  };

  slotForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(slotForm);

    const slot: RoutineSlot = {
      id: "",
      season: String(formData.get("season")) as RoutineSlot["season"],
      dayOfWeek: parseNumber(formData.get("dayOfWeek"), 1),
      startHour: parseNumber(formData.get("startHour"), 9),
      endHour: parseNumber(formData.get("endHour"), 10),
      title: String(formData.get("title") ?? "").trim(),
      photoUrl: String(formData.get("photoUrl") ?? "").trim(),
      notes: String(formData.get("notes") ?? "").trim() || undefined,
    };

    await saveRoutineSlot(slot);
    slotForm.reset();
    await renderRoutinePreview();
  });

  eventForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(eventForm);
    const createdAt = new Date().toISOString();

    const item: SpecialEvent = {
      id: "",
      date: createdAt.slice(0, 10),
      createdAt,
      title: String(formData.get("title") ?? "").trim(),
      photoUrl: String(formData.get("photoUrl") ?? "").trim(),
      notes: String(formData.get("notes") ?? "").trim() || undefined,
    };

    await saveSpecialEvent(item);
    eventForm.reset();
    await renderRoutinePreview();
  });

  await renderRoutinePreview();
  await renderQueue();
}
