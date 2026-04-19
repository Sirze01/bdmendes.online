import { getDayLabel, getSeason, resolveActivity } from "./tracker";
import { getTrackerDataset } from "./store";

function toLocalDateInputValue(date: Date): string {
  const pad = (value: number) => value.toString().padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function toLocalTimeInputValue(date: Date): string {
  const pad = (value: number) => value.toString().padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function parseDateTime(dateValue: string, timeValue: string): Date {
  return new Date(`${dateValue}T${timeValue}:00`);
}

export async function mountTracker(root: Element | null): Promise<void> {
  if (!(root instanceof HTMLElement)) return;

  const dateInput = root.querySelector<HTMLInputElement>("[data-role='date']");
  const timeInput = root.querySelector<HTMLInputElement>("[data-role='time']");
  const liveButton =
    root.querySelector<HTMLButtonElement>("[data-role='live']");
  const summaryChip = root.querySelector<HTMLElement>(
    "[data-role='summary-chip']",
  );
  const activityTitle = root.querySelector<HTMLElement>(
    "[data-role='activity-title']",
  );
  const activityNotes = root.querySelector<HTMLElement>(
    "[data-role='activity-notes']",
  );
  const activityImage = root.querySelector<HTMLImageElement>(
    "[data-role='activity-image']",
  );
  const timetableBody = root.querySelector<HTMLElement>(
    "[data-role='timetable-body']",
  );
  const statusBadge = root.querySelector<HTMLElement>(".badge");
  const initialDataset = root.dataset.initialTrackerDataset;

  if (
    !dateInput ||
    !timeInput ||
    !liveButton ||
    !summaryChip ||
    !activityTitle ||
    !activityNotes ||
    !activityImage ||
    !timetableBody ||
    !statusBadge
  ) {
    return;
  }

  const dataset = initialDataset
    ? (JSON.parse(initialDataset) as Awaited<
        ReturnType<typeof getTrackerDataset>
      >)
    : await getTrackerDataset();

  const now = new Date();
  dateInput.value = toLocalDateInputValue(now);
  timeInput.value = toLocalTimeInputValue(now);

  const renderTimetable = () => {
    timetableBody.innerHTML = "";
    if (dataset.slots.length === 0) {
      const row = document.createElement("tr");
      row.innerHTML =
        "<td colspan='4' class='text-base-content/70'>No routine slots found in PocketBase.</td>";
      timetableBody.appendChild(row);
      return;
    }

    dataset.slots.forEach((slot) => {
      const row = document.createElement("tr");
      row.innerHTML = `
        <td class='capitalize'>${slot.season}</td>
        <td>${getDayLabel(slot.dayOfWeek)}</td>
        <td>${slot.startHour}:00 - ${slot.endHour}:00</td>
        <td>${slot.title}</td>
      `;
      timetableBody.appendChild(row);
    });
  };

  const renderActivity = () => {
    const selectedDate = parseDateTime(dateInput.value, timeInput.value);
    const season = getSeason(selectedDate);
    const activity = resolveActivity(selectedDate, dataset);

    summaryChip.textContent = `${selectedDate.toLocaleString()} · ${season}`;
    activityTitle.textContent = activity.title;
    activityNotes.textContent = activity.notes ?? "No additional notes.";

    if (activity.photoUrl) {
      activityImage.src = activity.photoUrl;
      activityImage.classList.remove("hidden");
    } else {
      activityImage.removeAttribute("src");
      activityImage.classList.add("hidden");
    }

    statusBadge.className = "badge";
    if (activity.source === "event")
      statusBadge.classList.add("badge-secondary");
    if (activity.source === "activity")
      statusBadge.classList.add("badge-accent");
    if (activity.source === "none") statusBadge.classList.add("badge-ghost");
    statusBadge.textContent = activity.source;
  };

  liveButton.addEventListener("click", () => {
    const liveNow = new Date();
    dateInput.value = toLocalDateInputValue(liveNow);
    timeInput.value = toLocalTimeInputValue(liveNow);
    renderActivity();
  });

  dateInput.addEventListener("change", renderActivity);
  timeInput.addEventListener("change", renderActivity);

  renderTimetable();
  renderActivity();

  if (initialDataset) {
    void getTrackerDataset()
      .then((freshDataset) => {
        if (freshDataset.slots.length === 0 && freshDataset.events.length === 0)
          return;
        dataset.slots = freshDataset.slots;
        dataset.events = freshDataset.events;
        renderTimetable();
        renderActivity();
      })
      .catch(() => {
        // Keep the server-rendered dataset if the refresh request fails.
      });
  }
}
