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

function getLatestActivityMoment(
  slot: {
    season: "spring" | "summer" | "autumn" | "winter";
    dayOfWeek: number;
    startHour: number;
    endHour: number;
  },
  now: Date,
): Date {
  const latestHour = Math.max(slot.startHour, slot.endHour - 1);

  for (let offset = 0; offset <= 370; offset += 1) {
    const candidateDate = new Date(now);
    candidateDate.setDate(now.getDate() - offset);

    if (
      candidateDate.getDay() !== slot.dayOfWeek ||
      getSeason(candidateDate) !== slot.season
    ) {
      continue;
    }

    candidateDate.setHours(latestHour, 59, 0, 0);
    if (candidateDate <= now) {
      return candidateDate;
    }
  }

  return now;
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
  const activityGallery = root.querySelector<HTMLElement>(
    "[data-role='activity-gallery']",
  );
  const lightbox = root.querySelector<HTMLDialogElement>(
    "[data-role='image-lightbox']",
  );
  const lightboxImage = root.querySelector<HTMLImageElement>(
    "[data-role='lightbox-image']",
  );
  const lightboxPrev = root.querySelector<HTMLButtonElement>(
    "[data-role='lightbox-prev']",
  );
  const lightboxNext = root.querySelector<HTMLButtonElement>(
    "[data-role='lightbox-next']",
  );
  const activitiesGroups = root.querySelector<HTMLElement>(
    "[data-role='activities-groups']",
  );
  const dateTimeArea = root.querySelector<HTMLElement>(
    "[data-role='datetime-chip-area']",
  );
  const dateTimeDropdown =
    dateTimeArea?.querySelector<HTMLDetailsElement>("details");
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
    !activityGallery ||
    !lightbox ||
    !lightboxImage ||
    !lightboxPrev ||
    !lightboxNext ||
    !activitiesGroups ||
    !statusBadge
  ) {
    return;
  }

  let currentPhotoUrls: string[] = [];
  let lightboxIndex = 0;

  const renderLightbox = () => {
    if (!currentPhotoUrls.length) return;
    lightboxImage.src = currentPhotoUrls[lightboxIndex] ?? "";
  };

  const openLightboxAt = (index: number) => {
    if (!currentPhotoUrls.length) return;
    lightboxIndex = Math.max(0, Math.min(index, currentPhotoUrls.length - 1));
    renderLightbox();
    if (!lightbox.open) {
      lightbox.showModal();
    }
  };

  const dataset = initialDataset
    ? (JSON.parse(initialDataset) as Awaited<
        ReturnType<typeof getTrackerDataset>
      >)
    : await getTrackerDataset();

  const now = new Date();
  dateInput.value = toLocalDateInputValue(now);
  timeInput.value = toLocalTimeInputValue(now);

  const renderActivities = () => {
    activitiesGroups.innerHTML = "";
    if (dataset.slots.length === 0) {
      activitiesGroups.innerHTML =
        "<p class='text-base-content/70'>No tracker activities found in PocketBase.</p>";
      return;
    }

    const seasons = ["spring", "summer", "autumn", "winter"] as const;

    for (const season of seasons) {
      const seasonSlots = dataset.slots.filter(
        (slot) => slot.season === season,
      );
      if (seasonSlots.length === 0) continue;

      const details = document.createElement("details");
      details.className =
        "collapse collapse-arrow bg-base-100 border border-base-300";
      details.addEventListener("toggle", () => {
        if (!details.open) return;
        activitiesGroups.querySelectorAll("details").forEach((group) => {
          if (group !== details) {
            group.removeAttribute("open");
          }
        });
      });

      const summary = document.createElement("summary");
      summary.className = "collapse-title font-medium capitalize";
      summary.textContent = `${season} (${seasonSlots.length})`;

      const body = document.createElement("div");
      body.className = "collapse-content";

      const list = document.createElement("ul");
      list.className = "space-y-2";

      seasonSlots.forEach((slot) => {
        const item = document.createElement("li");
        item.className =
          "rounded-lg border border-base-300 bg-base-200 p-3 cursor-pointer hover:border-base-content/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-base-content/40";
        item.tabIndex = 0;
        item.innerHTML = `
          <p class='font-medium'>${slot.title}</p>
          <p class='text-sm text-base-content/70'>${getDayLabel(slot.dayOfWeek)} · ${slot.startHour}:00 - ${slot.endHour}:00</p>
        `;

        const applyLatestMoment = () => {
          const latestMoment = getLatestActivityMoment(slot, new Date());
          dateInput.value = toLocalDateInputValue(latestMoment);
          timeInput.value = toLocalTimeInputValue(latestMoment);
          renderActivity();
        };

        item.addEventListener("click", applyLatestMoment);
        item.addEventListener("keydown", (event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          applyLatestMoment();
        });

        list.appendChild(item);
      });

      body.appendChild(list);
      details.appendChild(summary);
      details.appendChild(body);
      activitiesGroups.appendChild(details);
    }
  };

  const renderActivity = () => {
    const selectedDate = parseDateTime(dateInput.value, timeInput.value);
    const season = getSeason(selectedDate);
    const activity = resolveActivity(selectedDate, dataset);

    summaryChip.textContent = `${selectedDate.toLocaleString()} · ${season}`;
    activityTitle.textContent = activity.title;
    activityNotes.textContent = activity.notes ?? "No additional notes.";

    currentPhotoUrls = Array.isArray(activity.photoUrls)
      ? activity.photoUrls.filter(Boolean)
      : activity.photoUrl
        ? [activity.photoUrl]
        : [];

    activityGallery.innerHTML = "";
    if (currentPhotoUrls.length > 1) {
      activityGallery.classList.remove("hidden");
      currentPhotoUrls.forEach((url, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className =
          "rounded-md overflow-hidden border border-base-300 hover:border-base-content/40";
        button.innerHTML = `<img src='${url}' alt='Activity photo ${index + 1}' class='w-full h-20 object-cover' loading='lazy' />`;
        button.addEventListener("click", () => {
          activityImage.src = url;
          openLightboxAt(index);
        });
        activityGallery.appendChild(button);
      });
    } else {
      activityGallery.classList.add("hidden");
    }

    if (currentPhotoUrls.length > 0) {
      activityImage.src = currentPhotoUrls[0];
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

  activityImage.addEventListener("click", () => {
    if (!currentPhotoUrls.length) return;
    const currentIndex = Math.max(
      0,
      currentPhotoUrls.findIndex((url) => url === activityImage.src),
    );
    openLightboxAt(currentIndex);
  });

  lightboxPrev.addEventListener("click", () => {
    if (!currentPhotoUrls.length) return;
    lightboxIndex =
      (lightboxIndex - 1 + currentPhotoUrls.length) % currentPhotoUrls.length;
    renderLightbox();
  });

  lightboxNext.addEventListener("click", () => {
    if (!currentPhotoUrls.length) return;
    lightboxIndex = (lightboxIndex + 1) % currentPhotoUrls.length;
    renderLightbox();
  });

  liveButton.addEventListener("click", () => {
    const liveNow = new Date();
    dateInput.value = toLocalDateInputValue(liveNow);
    timeInput.value = toLocalTimeInputValue(liveNow);
    renderActivity();
  });

  if (dateTimeArea && dateTimeDropdown) {
    document.addEventListener(
      "click",
      (event) => {
        if (!dateTimeDropdown.open) return;
        const target = event.target;
        if (!(target instanceof Node)) return;
        if (dateTimeArea.contains(target)) return;
        dateTimeDropdown.removeAttribute("open");
      },
      true,
    );
  }

  dateInput.addEventListener("change", renderActivity);
  timeInput.addEventListener("change", renderActivity);

  renderActivities();
  renderActivity();

  if (initialDataset) {
    void getTrackerDataset()
      .then((freshDataset) => {
        if (freshDataset.slots.length === 0 && freshDataset.events.length === 0)
          return;
        dataset.slots = freshDataset.slots;
        dataset.events = freshDataset.events;
        renderActivities();
        renderActivity();
      })
      .catch(() => {
        // Keep the server-rendered dataset if the refresh request fails.
      });
  }
}
