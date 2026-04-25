import {
  findNextScheduledMoment,
  findPreviousScheduledMoment,
  getDayLabel,
  getSeason,
  resolveActivity,
} from "./tracker";
import { getTrackerDataset } from "./store";
import type { SpecialEvent } from "./types";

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

function parseEventStart(event: SpecialEvent): Date | null {
  if (event.startAt) {
    const parsed = new Date(event.startAt);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }

  if (event.date) {
    const parsed = new Date(`${event.date}T12:00:00`);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }

  return null;
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function getEventPhotoUrl(event: SpecialEvent): string {
  if (Array.isArray(event.imageUrls) && event.imageUrls.length > 0) {
    const firstImage = event.imageUrls.find((url) => typeof url === "string");
    if (firstImage) return firstImage;
  }

  return "";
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
  const prevDayButton = root.querySelector<HTMLButtonElement>(
    "[data-role='prev-day']",
  );
  const nextDayButton = root.querySelector<HTMLButtonElement>(
    "[data-role='next-day']",
  );
  const nextScheduledButton = root.querySelector<HTMLButtonElement>(
    "[data-role='next-scheduled']",
  );
  const jumpYesterdayButton = root.querySelector<HTMLButtonElement>(
    "[data-role='jump-yesterday']",
  );
  const jumpTodayButton = root.querySelector<HTMLButtonElement>(
    "[data-role='jump-today']",
  );
  const jumpTomorrowButton = root.querySelector<HTMLButtonElement>(
    "[data-role='jump-tomorrow']",
  );
  const summaryChip = root.querySelector<HTMLElement>(
    "[data-role='summary-chip']",
  );
  const activityTitle = root.querySelector<HTMLElement>(
    "[data-role='activity-title']",
  );
  const activitySwipeCard = root.querySelector<HTMLElement>(
    "[data-role='activity-swipe']",
  );
  const activityPrevButton = root.querySelector<HTMLButtonElement>(
    "[data-role='activity-prev']",
  );
  const activityNextButton = root.querySelector<HTMLButtonElement>(
    "[data-role='activity-next']",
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
  const timelineDays = root.querySelector<HTMLElement>(
    "[data-role='timeline-days']",
  );
  const eventPrevButton = root.querySelector<HTMLButtonElement>(
    "[data-role='event-prev']",
  );
  const eventNextButton = root.querySelector<HTMLButtonElement>(
    "[data-role='event-next']",
  );
  const eventSlideCount = root.querySelector<HTMLElement>(
    "[data-role='event-slide-count']",
  );
  const eventSlideCard = root.querySelector<HTMLElement>(
    "[data-role='event-slide-card']",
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
    !prevDayButton ||
    !nextDayButton ||
    !nextScheduledButton ||
    !jumpYesterdayButton ||
    !jumpTodayButton ||
    !jumpTomorrowButton ||
    !summaryChip ||
    !activityTitle ||
    !activitySwipeCard ||
    !activityPrevButton ||
    !activityNextButton ||
    !activityNotes ||
    !activityImage ||
    !activityGallery ||
    !lightbox ||
    !lightboxImage ||
    !lightboxPrev ||
    !lightboxNext ||
    !activitiesGroups ||
    !timelineDays ||
    !eventPrevButton ||
    !eventNextButton ||
    !eventSlideCount ||
    !eventSlideCard ||
    !statusBadge
  ) {
    return;
  }

  let currentPhotoUrls: string[] = [];
  let lightboxIndex = 0;
  let eventSlideIndex = 0;

  const bindSwipeNavigation = (
    element: HTMLElement,
    options: {
      onSwipeLeft: () => void;
      onSwipeRight: () => void;
    },
  ) => {
    let pointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let suppressClick = false;

    element.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse") return;
      if (event.button !== 0) return;
      pointerId = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;
      suppressClick = false;
    });

    element.addEventListener("pointerup", (event) => {
      if (pointerId === null || event.pointerId !== pointerId) return;

      const deltaX = event.clientX - startX;
      const deltaY = event.clientY - startY;
      const absX = Math.abs(deltaX);
      const absY = Math.abs(deltaY);
      pointerId = null;

      if (absX < 56 || absX <= absY * 1.25) return;

      suppressClick = true;
      if (deltaX < 0) {
        options.onSwipeLeft();
        return;
      }

      options.onSwipeRight();
    });

    element.addEventListener("pointercancel", () => {
      pointerId = null;
    });

    element.addEventListener(
      "click",
      (event) => {
        if (!suppressClick) return;
        event.preventDefault();
        event.stopPropagation();
        suppressClick = false;
      },
      true,
    );
  };

  activityTitle.setAttribute("tabindex", "-1");

  const focusCurrentActivity = () => {
    const activitySection = activityTitle.closest("section");
    activitySection?.scrollIntoView({ behavior: "smooth", block: "start" });
    activityTitle.focus({ preventScroll: true });
  };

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

  const getSelectedDateTime = () => {
    const selected = parseDateTime(dateInput.value, timeInput.value);
    return Number.isNaN(selected.getTime()) ? new Date() : selected;
  };

  const applySelectedDateTime = (nextDate: Date) => {
    dateInput.value = toLocalDateInputValue(nextDate);
    timeInput.value = toLocalTimeInputValue(nextDate);
    renderActivity();
    renderTimeline();
  };

  const shiftSelectedDay = (offsetDays: number) => {
    const selected = getSelectedDateTime();
    selected.setDate(selected.getDate() + offsetDays);
    applySelectedDateTime(selected);
  };

  const jumpToTodayOffset = (offsetDays: number) => {
    const selected = getSelectedDateTime();
    const next = new Date();
    next.setDate(next.getDate() + offsetDays);
    next.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
    applySelectedDateTime(next);
  };

  const sortedEvents = () =>
    [...dataset.events]
      .map((event) => ({ event, start: parseEventStart(event) }))
      .filter(
        (item): item is { event: SpecialEvent; start: Date } =>
          item.start instanceof Date,
      )
      .sort((a, b) => a.start.getTime() - b.start.getTime());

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
          focusCurrentActivity();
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

  const renderTimeline = () => {
    timelineDays.innerHTML = "";

    const selected = getSelectedDateTime();
    const events = sortedEvents();

    for (let offset = -3; offset <= 3; offset += 1) {
      const day = new Date(selected);
      day.setDate(selected.getDate() + offset);
      day.setHours(0, 0, 0, 0);

      const season = getSeason(day);
      const slotMarkers = dataset.slots
        .filter(
          (slot) => slot.season === season && slot.dayOfWeek === day.getDay(),
        )
        .sort((a, b) => a.startHour - b.startHour)
        .map((slot) => ({
          label: `${slot.startHour.toString().padStart(2, "0")}:00`,
          title: slot.title,
          hour: slot.startHour,
          minute: 0,
        }));

      const eventMarkers = events
        .filter((item) => isSameDay(item.start, day))
        .map((item) => ({
          label: item.start.toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
          title: item.event.title,
          hour: item.start.getHours(),
          minute: item.start.getMinutes(),
        }));

      const markers = [...slotMarkers, ...eventMarkers]
        .sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));

      const card = document.createElement("div");
      card.className =
        "min-w-52 snap-start rounded-xl border border-base-300 bg-base-100 p-3 space-y-2";
      if (isSameDay(day, selected)) {
        card.classList.add("ring", "ring-primary/30");
      }

      const header = document.createElement("button");
      header.type = "button";
      header.className =
        "w-full text-left rounded-lg px-2 py-1.5 hover:bg-base-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary/50";
      header.innerHTML = `
        <p class='text-xs text-base-content/70'>${day.toLocaleDateString([], { month: "short", day: "numeric" })}</p>
        <p class='font-medium'>${getDayLabel(day.getDay())}</p>
      `;
      header.addEventListener("click", () => {
        const next = new Date(day);
        next.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
        applySelectedDateTime(next);
      });
      card.appendChild(header);

      if (markers.length === 0) {
        const empty = document.createElement("p");
        empty.className = "text-xs text-base-content/60 px-2";
        empty.textContent = "No scheduled items";
        card.appendChild(empty);
      } else {
        const list = document.createElement("ul");
        list.className = "space-y-1 max-h-56 overflow-y-auto pr-1";

        markers.forEach((marker) => {
          const li = document.createElement("li");
          const button = document.createElement("button");
          button.type = "button";
          button.className =
            "w-full rounded-md border border-base-300 bg-base-200 px-2 py-1 text-left hover:border-base-content/30";
          button.innerHTML = `
            <p class='text-xs text-base-content/70'>${marker.label}</p>
            <p class='text-sm font-medium line-clamp-1'>${marker.title}</p>
          `;
          button.addEventListener("click", () => {
            const next = new Date(day);
            next.setHours(marker.hour, marker.minute, 0, 0);
            applySelectedDateTime(next);
            focusCurrentActivity();
          });
          li.appendChild(button);
          list.appendChild(li);
        });

        card.appendChild(list);
      }

      timelineDays.appendChild(card);
    }
  };

  const renderEventSlider = () => {
    const events = sortedEvents();
    eventSlideCard.innerHTML = "";

    if (events.length === 0) {
      eventSlideCount.textContent = "No dated events configured.";
      eventSlideCard.innerHTML =
        "<p class='text-sm text-base-content/70'>Add events in PocketBase to use the slider.</p>";
      eventPrevButton.disabled = true;
      eventNextButton.disabled = true;
      return;
    }

    eventSlideIndex = Math.max(0, Math.min(eventSlideIndex, events.length - 1));
    const current = events[eventSlideIndex];
    eventSlideCount.textContent = `${eventSlideIndex + 1} / ${events.length}`;

    const imageUrl = getEventPhotoUrl(current.event);
    const imageBlock = imageUrl
      ? `<img src='${imageUrl}' alt='${current.event.title}' class='w-full h-48 sm:h-full rounded-lg object-cover border border-base-300' loading='lazy' />`
      : "<div class='w-full h-48 sm:h-full rounded-lg border border-dashed border-base-300 bg-base-200 grid place-items-center text-sm text-base-content/60'>No image</div>";

    eventSlideCard.innerHTML = `
      <div>${imageBlock}</div>
      <div class='space-y-2'>
        <p class='text-sm text-base-content/70'>${current.start.toLocaleString()}</p>
        <h4 class='text-lg font-semibold'>${current.event.title}</h4>
        <p class='text-sm text-base-content/80'>${current.event.notes ?? "No extra notes for this event."}</p>
        <button data-role='go-to-event' class='btn btn-sm btn-primary mt-2' type='button'>Go To Event</button>
      </div>
    `;

    const goToEventButton = eventSlideCard.querySelector<HTMLButtonElement>(
      "[data-role='go-to-event']",
    );
    goToEventButton?.addEventListener("click", () => {
      applySelectedDateTime(current.start);
      focusCurrentActivity();
    });

    eventPrevButton.disabled = events.length <= 1;
    eventNextButton.disabled = events.length <= 1;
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

  prevDayButton.addEventListener("click", () => {
    shiftSelectedDay(-1);
  });

  nextDayButton.addEventListener("click", () => {
    shiftSelectedDay(1);
  });

  jumpYesterdayButton.addEventListener("click", () => {
    jumpToTodayOffset(-1);
  });

  jumpTodayButton.addEventListener("click", () => {
    jumpToTodayOffset(0);
  });

  jumpTomorrowButton.addEventListener("click", () => {
    jumpToTodayOffset(1);
  });

  nextScheduledButton.addEventListener("click", () => {
    const nextMoment = findNextScheduledMoment(getSelectedDateTime(), dataset);
    if (!nextMoment) return;
    applySelectedDateTime(nextMoment);
    focusCurrentActivity();
  });

  bindSwipeNavigation(activitySwipeCard, {
    onSwipeLeft: () => {
      const nextMoment = findNextScheduledMoment(getSelectedDateTime(), dataset);
      if (!nextMoment) return;
      applySelectedDateTime(nextMoment);
      focusCurrentActivity();
    },
    onSwipeRight: () => {
      const previousMoment = findPreviousScheduledMoment(
        getSelectedDateTime(),
        dataset,
      );
      if (!previousMoment) return;
      applySelectedDateTime(previousMoment);
      focusCurrentActivity();
    },
  });

  activityPrevButton.addEventListener("click", () => {
    const previousMoment = findPreviousScheduledMoment(
      getSelectedDateTime(),
      dataset,
    );
    if (!previousMoment) return;
    applySelectedDateTime(previousMoment);
    focusCurrentActivity();
  });

  activityNextButton.addEventListener("click", () => {
    const nextMoment = findNextScheduledMoment(getSelectedDateTime(), dataset);
    if (!nextMoment) return;
    applySelectedDateTime(nextMoment);
    focusCurrentActivity();
  });

  bindSwipeNavigation(eventSlideCard, {
    onSwipeLeft: () => {
      const events = sortedEvents();
      if (events.length <= 1) return;
      eventSlideIndex = (eventSlideIndex + 1) % events.length;
      renderEventSlider();
    },
    onSwipeRight: () => {
      const events = sortedEvents();
      if (events.length <= 1) return;
      eventSlideIndex =
        (eventSlideIndex - 1 + events.length) % Math.max(1, events.length);
      renderEventSlider();
    },
  });

  eventPrevButton.addEventListener("click", () => {
    const events = sortedEvents();
    if (events.length <= 1) return;
    eventSlideIndex =
      (eventSlideIndex - 1 + events.length) % Math.max(1, events.length);
    renderEventSlider();
  });

  eventNextButton.addEventListener("click", () => {
    const events = sortedEvents();
    if (events.length <= 1) return;
    eventSlideIndex = (eventSlideIndex + 1) % events.length;
    renderEventSlider();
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

  dateInput.addEventListener("change", () => {
    renderActivity();
    renderTimeline();
  });
  timeInput.addEventListener("change", () => {
    renderActivity();
    renderTimeline();
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT")
    ) {
      return;
    }

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      shiftSelectedDay(-1);
      return;
    }

    if (event.key === "ArrowRight") {
      event.preventDefault();
      shiftSelectedDay(1);
    }
  });

  renderActivities();
  renderActivity();
  renderTimeline();
  renderEventSlider();

  if (initialDataset) {
    void getTrackerDataset()
      .then((freshDataset) => {
        if (freshDataset.slots.length === 0 && freshDataset.events.length === 0)
          return;
        dataset.slots = freshDataset.slots;
        dataset.events = freshDataset.events;
        renderActivities();
        renderActivity();
        renderTimeline();
        renderEventSlider();
      })
      .catch(() => {
        // Keep the server-rendered dataset if the refresh request fails.
      });
  }
}
