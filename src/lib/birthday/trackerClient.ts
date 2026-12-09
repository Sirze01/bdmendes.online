import {
  eventRange,
  findNextScheduledMoment,
  findPreviousScheduledMoment,
  getDayLabel,
  getSeason,
  resolveActivity,
  routinesOn,
} from "./tracker";
import { getTrackerDataset } from "./store";
import type { Activity, ResolvedActivity, Season, TrackerDataset } from "./types";
import { SEASONS } from "./types";
import {
  addDays,
  DAY_NAMES,
  DAY_SHORT,
  describeDays,
  escapeHtml,
  formatDayMonth,
  isSameDay,
  minutesToLabel,
  SEASON_ICONS,
  SEASON_LABELS,
  toLocalDateValue,
  toLocalTimeValue,
  WEEK_ORDER,
} from "./util";

const SOURCE_BADGES: Record<ResolvedActivity["source"], [string, string]> = {
  event: ["🎉 Special event", "badge-secondary"],
  activity: ["Routine", "badge-accent"],
  none: ["Free time", "badge-ghost"],
};

function timeLabel(date: Date): string {
  return toLocalTimeValue(date);
}

function describeRange(start?: Date, end?: Date): string {
  if (!start || !end) return "";
  const endsAtMidnight = end.getHours() === 0 && end.getMinutes() === 0;
  const lastDay = endsAtMidnight ? addDays(end, -1) : end;
  if (isSameDay(start, lastDay)) {
    const endLabel = endsAtMidnight ? "24:00" : timeLabel(end);
    return `${timeLabel(start)} – ${endLabel} · ${getDayLabel(start.getDay())}`;
  }
  return `${formatDayMonth(start)} ${timeLabel(start)} – ${formatDayMonth(lastDay)} ${endsAtMidnight ? "24:00" : timeLabel(end)}`;
}

/** Bind horizontal swipes (touch/pen only) on `element`. */
function bindSwipe(
  element: HTMLElement,
  onSwipe: (direction: "left" | "right") => void,
): void {
  let pointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let suppressClick = false;

  element.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" || event.button !== 0) return;
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    suppressClick = false;
  });
  element.addEventListener("pointerup", (event) => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    pointerId = null;
    const deltaX = event.clientX - startX;
    const deltaY = event.clientY - startY;
    if (Math.abs(deltaX) < 56 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.25) return;
    suppressClick = true;
    onSwipe(deltaX < 0 ? "left" : "right");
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
}

/** The most recent moment (up to now) this routine was happening, else the next one. */
function nearestOccurrence(slot: Activity, from: Date): Date {
  for (const direction of [-1, 1]) {
    for (let offset = 0; offset <= 370; offset += 1) {
      const day = addDays(from, offset * direction);
      if (!slot.days.includes(day.getDay()) || !slot.seasons.includes(getSeason(day))) {
        continue;
      }
      const moment = new Date(day);
      moment.setHours(0, slot.startMinute, 0, 0);
      if (direction === -1 && moment > from) continue;
      return moment;
    }
  }
  return from;
}

export async function mountTracker(root: Element | null): Promise<void> {
  if (!(root instanceof HTMLElement)) return;

  const q = <T extends HTMLElement>(role: string) =>
    root.querySelector<T>(`[data-role='${role}']`);

  const els = {
    date: q<HTMLInputElement>("date"),
    time: q<HTMLInputElement>("time"),
    live: q<HTMLButtonElement>("live"),
    prevDay: q<HTMLButtonElement>("prev-day"),
    nextDay: q<HTMLButtonElement>("next-day"),
    seasonChip: q("season-chip"),
    spotlight: q("activity-swipe"),
    badge: q("activity-badge"),
    when: q("activity-when"),
    title: q("activity-title"),
    notes: q("activity-notes"),
    image: q<HTMLImageElement>("activity-image"),
    gallery: q("activity-gallery"),
    prev: q<HTMLButtonElement>("activity-prev"),
    next: q<HTMLButtonElement>("activity-next"),
    detail: q<HTMLDialogElement>("detail-modal"),
    detailBox: q("detail-box"),
    detailMedia: q("detail-media"),
    detailImage: q<HTMLImageElement>("detail-image"),
    detailZoom: q<HTMLButtonElement>("detail-zoom"),
    viewer: q<HTMLDialogElement>("photo-viewer"),
    viewerImage: q<HTMLImageElement>("photo-viewer-image"),
    detailGallery: q("detail-gallery"),
    detailBadge: q("detail-badge"),
    detailWhen: q("detail-when"),
    detailTitle: q("detail-title"),
    detailNotes: q("detail-notes"),
    detailPrev: q<HTMLButtonElement>("detail-prev"),
    detailNext: q<HTMLButtonElement>("detail-next"),
    timeline: q("timeline-days"),
    eventList: q("event-list"),
    routineSeasons: q("routine-seasons"),
    routineDays: q("routine-days"),
    routineList: q("routine-list"),
  };
  if (Object.values(els).some((element) => !element)) return;
  const e = els as { [K in keyof typeof els]: NonNullable<(typeof els)[K]> };

  const initial = root.dataset.initialTrackerDataset;
  const dataset: TrackerDataset = initial
    ? (JSON.parse(initial) as TrackerDataset)
    : await getTrackerDataset();

  let photos: string[] = [];
  // what the detail modal shows: the item at the selected moment, and which photo
  let detailKey = "";
  let detailPhotoIndex = 0;
  // null: follow the selected date
  let routineSeason: Season | null = null;
  let routineDay: number | null = null;

  const selected = (): Date => {
    const parsed = new Date(`${e.date.value}T${e.time.value || "00:00"}:00`);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  };

  const select = (moment: Date) => {
    e.date.value = toLocalDateValue(moment);
    e.time.value = toLocalTimeValue(moment);
    render();
  };

  /** Fill the modal; `photoIndex` picks a photo, else a new item starts at its first. */
  const renderDetail = (photoIndex?: number) => {
    const activity = resolveActivity(selected(), dataset);
    const key = `${activity.source}|${activity.title}|${activity.startsAt?.getTime() ?? ""}`;
    if (photoIndex !== undefined) detailPhotoIndex = photoIndex;
    else if (key !== detailKey) detailPhotoIndex = 0;
    detailKey = key;
    const [badgeText, badgeClass] = SOURCE_BADGES[activity.source];
    e.detailBadge.className = `badge ${badgeClass}`;
    e.detailBadge.textContent = badgeText;
    e.detailWhen.textContent = describeRange(activity.startsAt, activity.endsAt);
    e.detailTitle.textContent = activity.title;
    e.detailNotes.textContent = activity.notes ?? "";
    e.detailNotes.classList.toggle("hidden", !activity.notes);

    const urls = activity.photoUrls;
    e.detailMedia.classList.toggle("hidden", urls.length === 0);
    e.detailGallery.innerHTML = "";
    e.detailGallery.classList.toggle("hidden", urls.length < 2);
    if (urls.length === 0) {
      e.detailImage.removeAttribute("src");
      return;
    }
    detailPhotoIndex = Math.min(detailPhotoIndex, urls.length - 1);
    e.detailImage.src = urls[detailPhotoIndex];
    e.detailImage.alt = activity.title;
    if (urls.length > 1) {
      urls.forEach((url, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `shrink-0 rounded-md overflow-hidden border-2 ${
          index === detailPhotoIndex ? "border-warning" : "border-transparent hover:border-base-content/40"
        }`;
        button.setAttribute("aria-label", `Show photo ${index + 1}`);
        if (index === detailPhotoIndex) button.setAttribute("aria-current", "true");
        const img = document.createElement("img");
        img.src = url;
        img.alt = "";
        img.loading = "lazy";
        img.className = "h-14 w-12 object-cover";
        button.appendChild(img);
        button.addEventListener("click", () => renderDetail(index));
        e.detailGallery.appendChild(button);
      });
    }
  };

  /** Show the modal's current photo full screen, on top of the modal. */
  const enlargePhoto = () => {
    if (!e.detailImage.src) return;
    e.viewerImage.src = e.detailImage.src;
    e.viewerImage.alt = e.detailImage.alt;
    if (!e.viewer.open) e.viewer.showModal();
  };

  /** Show the details of what happens at `moment` (default: the selected one). */
  const openDetail = (moment?: Date, photoIndex = 0) => {
    if (moment) select(moment);
    renderDetail(photoIndex);
    if (!e.detail.open) e.detail.showModal();
  };

  const renderSpotlight = () => {
    const moment = selected();
    const season = getSeason(moment);
    const activity = resolveActivity(moment, dataset);
    const [badgeText, badgeClass] = SOURCE_BADGES[activity.source];

    e.seasonChip.textContent = `${SEASON_ICONS[season]} ${SEASON_LABELS[season]}`;
    e.badge.className = `badge ${badgeClass}`;
    e.badge.textContent = badgeText;
    e.when.textContent = describeRange(activity.startsAt, activity.endsAt);
    e.title.textContent = activity.title;
    e.notes.textContent = activity.notes ?? "";
    e.notes.classList.toggle("hidden", !activity.notes);

    photos = activity.photoUrls;
    e.gallery.innerHTML = "";
    e.gallery.classList.toggle("hidden", photos.length < 2);
    if (photos.length > 1) {
      photos.forEach((url, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className =
          "rounded-md overflow-hidden border border-base-300 hover:border-base-content/40";
        button.setAttribute("aria-label", `Open photo ${index + 1}`);
        const img = document.createElement("img");
        img.src = url;
        img.alt = "";
        img.loading = "lazy";
        img.className = "w-full h-16 object-cover";
        button.appendChild(img);
        button.addEventListener("click", () => openDetail(undefined, index));
        e.gallery.appendChild(button);
      });
    }
    if (photos.length > 0) {
      e.image.src = photos[0];
      e.image.alt = activity.title;
      e.image.classList.remove("hidden");
    } else {
      e.image.removeAttribute("src");
      e.image.classList.add("hidden");
    }
  };

  const renderTimeline = () => {
    const moment = selected();
    const current = resolveActivity(moment, dataset);
    e.timeline.innerHTML = "";

    for (let offset = -3; offset <= 3; offset += 1) {
      const day = addDays(moment, offset);
      day.setHours(0, 0, 0, 0);
      const dayEnd = addDays(day, 1);

      const markers = [
        ...routinesOn(day, dataset.slots).map((slot) => ({
          start: new Date(day.getTime() + slot.startMinute * 60000),
          label: minutesToLabel(slot.startMinute),
          title: slot.title,
          event: false,
        })),
        ...dataset.events.flatMap((event) => {
          const range = eventRange(event);
          if (!range || range.end <= day || range.start >= dayEnd) return [];
          const startsToday = range.start >= day;
          return [
            {
              start: startsToday ? range.start : day,
              label: event.allDay || !startsToday ? "All day" : timeLabel(range.start),
              title: event.title,
              event: true,
            },
          ];
        }),
      ].sort((a, b) => a.start.getTime() - b.start.getTime());

      const isSelectedDay = offset === 0;
      const card = document.createElement("div");
      card.className = `min-w-48 w-48 snap-start rounded-lg border p-2 space-y-1 ${
        isSelectedDay ? "border-warning/60 bg-base-200/70" : "border-base-300"
      }`;

      const header = document.createElement("button");
      header.type = "button";
      header.className = "w-full text-left rounded-md px-2 py-1 hover:bg-base-200";
      header.innerHTML = `<span class='text-xs text-base-content/60'>${escapeHtml(formatDayMonth(day))}</span>
        <span class='block font-semibold'>${escapeHtml(getDayLabel(day.getDay()))}</span>`;
      header.addEventListener("click", () => {
        const next = new Date(day);
        next.setHours(moment.getHours(), moment.getMinutes(), 0, 0);
        select(next);
      });
      card.appendChild(header);

      const list = document.createElement("ul");
      list.className = "space-y-0.5 max-h-60 overflow-y-auto";
      if (markers.length === 0) {
        list.innerHTML = "<li class='text-xs text-base-content/60 px-2'>Nothing planned</li>";
      }
      markers.forEach((marker) => {
        const active =
          isSelectedDay &&
          current.startsAt?.getTime() === marker.start.getTime() &&
          current.title === marker.title;
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = `w-full rounded-md px-2 py-1 text-left hover:bg-base-300/60 ${
          active ? "bg-warning/15 ring-1 ring-warning/50" : ""
        }`;
        button.innerHTML = `<span class='text-xs ${marker.event ? "text-secondary" : "text-base-content/60"}'>${escapeHtml(marker.label)}${marker.event ? " · 🎉" : ""}</span>
          <span class='block text-sm font-medium line-clamp-2'>${escapeHtml(marker.title)}</span>`;
        if (active) button.setAttribute("aria-current", "true");
        button.addEventListener("click", () => openDetail(marker.start));
        item.appendChild(button);
        list.appendChild(item);
      });
      card.appendChild(list);
      e.timeline.appendChild(card);
    }

    // keep the selected day in view without moving the page
    const selectedCard = e.timeline.children[3] as HTMLElement | undefined;
    if (selectedCard) {
      e.timeline.scrollLeft =
        selectedCard.offsetLeft - (e.timeline.clientWidth - selectedCard.clientWidth) / 2;
    }
  };

  const renderEvents = () => {
    const now = new Date();
    const items = dataset.events
      .map((event) => ({ event, range: eventRange(event) }))
      .filter(
        (item): item is { event: (typeof dataset.events)[number]; range: { start: Date; end: Date } } =>
          !!item.range,
      );
    if (items.length === 0) {
      e.eventList.innerHTML =
        "<p class='text-base-content/70'>No special events yet. Just the routine.</p>";
      return;
    }
    const upcoming = items
      .filter((item) => item.range.end > now)
      .sort((a, b) => a.range.start.getTime() - b.range.start.getTime());
    const past = items
      .filter((item) => item.range.end <= now)
      .sort((a, b) => b.range.start.getTime() - a.range.start.getTime());

    const row = ({ event, range }: (typeof items)[number], isPast: boolean) => {
      const image = event.imageUrls?.[0];
      const happening = range.start <= now && now < range.end;
      const status = happening
        ? "<span class='badge badge-warning'>Happening now</span>"
        : isPast
          ? ""
          : "<span class='badge badge-outline'>Upcoming</span>";
      const when = event.allDay
        ? "All day"
        : `${timeLabel(range.start)} – ${timeLabel(range.end)}`;
      return `
        <div class='flex flex-col'>
          <button type='button' class='entry-row w-full text-left' data-event-id='${escapeHtml(event.id)}'>
            <div class='flex flex-col sm:flex-row items-start gap-4 px-4 py-4 ${isPast ? "opacity-75" : ""}'>
              ${
                image
                  ? `<img src='${escapeHtml(image)}' alt='' loading='lazy' class='max-h-32 w-full sm:w-32 rounded object-cover sm:aspect-square' />`
                  : ""
              }
              <div class='grow w-full'>
                <h3 class='text-xl font-bold'>${escapeHtml(event.title)}</h3>
                ${event.notes ? `<p class='py-1 text-base-content/80 line-clamp-3'>${escapeHtml(event.notes)}</p>` : ""}
                <div class='flex flex-wrap justify-end gap-2 mt-2'>
                  ${status}
                  <span class='badge badge-dash'>${escapeHtml(when)}</span>
                  <span class='badge badge-outline'>${escapeHtml(range.start.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }))}</span>
                </div>
              </div>
            </div>
          </button>
          <div class='divider my-0'></div>
        </div>`;
    };

    e.eventList.innerHTML =
      upcoming.map((item) => row(item, false)).join("") +
      (past.length
        ? `<p class='text-sm uppercase tracking-wide text-base-content/50 mt-4 mb-1 px-4'>Past</p>` +
          past.map((item) => row(item, true)).join("")
        : "");

    e.eventList.querySelectorAll<HTMLButtonElement>("[data-event-id]").forEach((button) => {
      const item = items.find((entry) => entry.event.id === button.dataset.eventId);
      if (!item) return;
      button.addEventListener("click", () => openDetail(item.range.start));
    });
  };

  const renderRoutines = () => {
    const season = routineSeason ?? getSeason(selected());
    e.routineSeasons.innerHTML = SEASONS.map(
      (value) =>
        `<button type='button' role='tab' aria-selected='${value === season}' data-season='${value}'
          class='btn btn-sm join-item ${value === season ? "btn-active btn-warning" : ""}'>
          <span aria-hidden='true'>${SEASON_ICONS[value]}</span><span class='hidden sm:inline'>${SEASON_LABELS[value]}</span>
        </button>`,
    ).join("");
    e.routineSeasons.querySelectorAll<HTMLButtonElement>("[data-season]").forEach((button) => {
      button.addEventListener("click", () => {
        routineSeason = button.dataset.season as Season;
        renderRoutines();
      });
    });

    const day = routineDay ?? selected().getDay();
    e.routineDays.innerHTML = WEEK_ORDER.map(
      (value) =>
        `<button type='button' role='tab' aria-selected='${value === day}' data-day='${value}'
          class='tab ${value === day ? "tab-active" : ""}'>${DAY_SHORT[value]}</button>`,
    ).join("");
    e.routineDays.querySelectorAll<HTMLButtonElement>("[data-day]").forEach((button) => {
      button.addEventListener("click", () => {
        routineDay = Number(button.dataset.day);
        renderRoutines();
      });
    });

    const routines = dataset.slots
      .filter((slot) => slot.seasons.includes(season) && slot.days.includes(day))
      .sort((a, b) => a.startMinute - b.startMinute || a.title.localeCompare(b.title));
    if (routines.length === 0) {
      e.routineList.innerHTML = `<p class='text-base-content/70 px-4 py-2'>Nothing planned on ${DAY_NAMES[day]}s in ${SEASON_LABELS[season].toLowerCase()}.</p>`;
      return;
    }
    e.routineList.innerHTML = routines
      .map(
        (slot) => `
        <button type='button' class='entry-row w-full text-left flex flex-col sm:flex-row sm:items-baseline gap-x-3 px-4 py-2.5 border-b border-base-300/60' data-routine-id='${escapeHtml(slot.id)}'>
          <span class='font-mono text-sm text-base-content/70 shrink-0 sm:w-28'>${minutesToLabel(slot.startMinute)}–${minutesToLabel(slot.endMinute)}</span>
          <span class='grow font-medium'>${escapeHtml(slot.title)}</span>
          ${slot.days.length > 1 ? `<span class='badge badge-outline shrink-0 hidden sm:inline-flex'>${escapeHtml(describeDays(slot.days))}</span>` : ""}
        </button>`,
      )
      .join("");
    e.routineList.querySelectorAll<HTMLButtonElement>("[data-routine-id]").forEach((button) => {
      const slot = routines.find((item) => item.id === button.dataset.routineId);
      if (!slot) return;
      button.addEventListener("click", () => {
        // stay in the chosen season, even if the selected date is in another one
        let from = new Date();
        while (getSeason(from) !== season || from.getDay() !== day) from = addDays(from, -1);
        from.setHours(23, 59, 0, 0);
        openDetail(nearestOccurrence(slot, from));
      });
    });
  };

  const render = () => {
    renderSpotlight();
    renderTimeline();
    renderRoutines();
    if (e.detail.open) renderDetail();
  };

  const step = (direction: "previous" | "next") => {
    const moment =
      direction === "next"
        ? findNextScheduledMoment(selected(), dataset)
        : findPreviousScheduledMoment(selected(), dataset);
    if (moment) select(moment);
  };

  const shiftDay = (days: number) => select(addDays(selected(), days));

  e.image.addEventListener("click", () => openDetail());
  e.detailImage.addEventListener("click", enlargePhoto);
  e.detailZoom.addEventListener("click", enlargePhoto);
  e.detailPrev.addEventListener("click", () => step("previous"));
  e.detailNext.addEventListener("click", () => step("next"));
  bindSwipe(e.detailBox, (direction) => step(direction === "left" ? "next" : "previous"));
  e.live.addEventListener("click", () => {
    routineSeason = null;
    routineDay = null;
    select(new Date());
  });
  e.prevDay.addEventListener("click", () => shiftDay(-1));
  e.nextDay.addEventListener("click", () => shiftDay(1));
  e.prev.addEventListener("click", () => step("previous"));
  e.next.addEventListener("click", () => step("next"));
  bindSwipe(e.spotlight, (direction) => step(direction === "left" ? "next" : "previous"));
  e.date.addEventListener("change", render);
  e.time.addEventListener("change", render);

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    if (e.viewer.open) return;
    if (e.detail.open) {
      // inside the modal the arrows move between activities and events
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        step(event.key === "ArrowLeft" ? "previous" : "next");
      }
      return;
    }
    if (
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      (target instanceof HTMLElement &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)))
    ) {
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      shiftDay(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      shiftDay(1);
    }
  });

  select(new Date());
  renderEvents();

  if (initial) {
    // the page may have been built with stale (or no) data
    void getTrackerDataset().then((fresh) => {
      if (fresh.slots.length === 0 && fresh.events.length === 0) return;
      dataset.slots = fresh.slots;
      dataset.events = fresh.events;
      render();
      renderEvents();
    });
  }
}
