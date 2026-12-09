import {
  countMessages,
  deleteActivity,
  deleteMessage,
  deleteSpecialEvent,
  getTrackerDataset,
  listMessages,
  moderateMessage,
  saveActivity,
  saveSpecialEvent,
  type MediaItem,
} from "./store";
import { eventRange, getSeason, routinesOn } from "./tracker";
import { isAuthenticated } from "./authState";
import { canAccessAdmin } from "./userStatusClient";
import { copyItems, createMediaEditor } from "./mediaEditor";
import {
  SEASONS,
  type Activity,
  type GuestbookMessage,
  type MessageStatus,
  type Season,
  type SpecialEvent,
  type TrackerDataset,
} from "./types";
import {
  addDays,
  DAY_NAMES,
  DAY_SHORT,
  describeDays,
  describeSeasons,
  escapeHtml,
  getPocketBase,
  labelToMinutes,
  minutesToLabel,
  parseLocal,
  SEASON_LABELS,
  toLocalDateTimeValue,
  toLocalDateValue,
  WEEK_ORDER,
} from "./util";

type Tab = "routines" | "events" | "guestbook";
type RoutineValues = Omit<Activity, "id" | "imageUrls" | "imageOrder">;
type EventValues = Omit<SpecialEvent, "id" | "date" | "imageUrls" | "imageOrder">;

const HOUR_PX = 30;

// Literal class names so Tailwind generates them.
const PALETTE = [
  "bg-primary/25 border-primary",
  "bg-secondary/25 border-secondary",
  "bg-accent/25 border-accent",
  "bg-info/25 border-info",
  "bg-success/25 border-success",
  "bg-warning/25 border-warning",
  "bg-error/20 border-error",
];

function colorFor(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

function timeRange(slot: { startMinute: number; endMinute: number }): string {
  return `${minutesToLabel(slot.startMinute)}–${minutesToLabel(slot.endMinute)}`;
}

function errorMessage(error: unknown): string {
  const data = (error as { response?: { data?: Record<string, { message?: string }> } })
    .response?.data;
  const details = data
    ? Object.entries(data)
        .map(([field, value]) => `${field}: ${value?.message ?? "invalid"}`)
        .join("; ")
    : "";
  return details || (error as Error).message || "Something went wrong.";
}

/** Laid-out blocks for one day column: overlapping blocks share the width. */
function layoutDay(slots: Activity[]) {
  const sorted = [...slots].sort(
    (a, b) => a.startMinute - b.startMinute || b.endMinute - a.endMinute,
  );
  const placed: { slot: Activity; lane: number; lanes: number }[] = [];
  let cluster: { slot: Activity; lane: number; lanes: number }[] = [];
  let clusterEnd = -1;
  const laneEnds: number[] = [];

  const closeCluster = () => {
    const lanes = Math.max(1, ...cluster.map((item) => item.lane + 1));
    cluster.forEach((item) => (item.lanes = lanes));
    placed.push(...cluster);
    cluster = [];
    laneEnds.length = 0;
  };

  for (const slot of sorted) {
    if (slot.startMinute >= clusterEnd && cluster.length) closeCluster();
    let lane = laneEnds.findIndex((end) => end <= slot.startMinute);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = slot.endMinute;
    cluster.push({ slot, lane, lanes: 1 });
    clusterEnd = Math.max(clusterEnd, slot.endMinute);
  }
  if (cluster.length) closeCluster();
  return placed;
}

/** Uncovered [start, end) minute ranges of a day. */
function gapsOf(slots: Activity[]): [number, number][] {
  const gaps: [number, number][] = [];
  let cursor = 0;
  [...slots]
    .sort((a, b) => a.startMinute - b.startMinute)
    .forEach((slot) => {
      if (slot.startMinute > cursor) gaps.push([cursor, slot.startMinute]);
      cursor = Math.max(cursor, slot.endMinute);
    });
  if (cursor < 1440) gaps.push([cursor, 1440]);
  return gaps;
}

function overlapsOf(values: RoutineValues, slots: Activity[], excludeIds: string[]) {
  return slots.filter(
    (slot) =>
      !excludeIds.includes(slot.id) &&
      slot.startMinute < values.endMinute &&
      values.startMinute < slot.endMinute &&
      slot.days.some((day) => values.days.includes(day)) &&
      slot.seasons.some((season) => values.seasons.includes(season)),
  );
}

export async function mountAdmin(root: Element | null): Promise<void> {
  if (!(root instanceof HTMLElement)) return;

  const pb = getPocketBase();
  if (!isAuthenticated(pb)) {
    window.location.replace("/auth?redirect=/admin");
    return;
  }
  if (!canAccessAdmin(pb)) {
    window.location.replace("/422");
    return;
  }

  const $ = <T extends Element = HTMLElement>(selector: string) => {
    const element = root.querySelector<T>(selector);
    if (!element) throw new Error(`Admin panel is missing ${selector}`);
    return element;
  };
  const role = <T extends Element = HTMLElement>(name: string) => $<T>(`[data-role='${name}']`);

  // ---- state ---------------------------------------------------------------
  let dataset: TrackerDataset = { slots: [], events: [] };
  let season: Season = getSeason(new Date());
  let view: "week" | "list" = window.matchMedia("(min-width: 640px)").matches ? "week" : "list";
  let search = "";
  let messageStatus: MessageStatus = "pending";

  // ---- feedback ------------------------------------------------------------
  const toasts = role("toasts");
  const toast = (message: string, kind: "success" | "error" | "info" = "success") => {
    const item = document.createElement("div");
    const style = { success: "alert-success", error: "alert-error", info: "alert-info" }[kind];
    item.className = `alert ${style} text-sm py-2`;
    item.textContent = message;
    toasts.appendChild(item);
    setTimeout(() => item.remove(), kind === "error" ? 7000 : 3500);
  };

  // ---- tabs ----------------------------------------------------------------
  const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-tab]"));
  const setTab = (tab: Tab) => {
    tabs.forEach((button) => {
      const active = button.dataset.tab === tab;
      button.classList.toggle("tab-active", active);
      button.setAttribute("aria-selected", String(active));
    });
    root.querySelectorAll<HTMLElement>("[data-panel]").forEach((panel) => {
      panel.classList.toggle("hidden", panel.dataset.panel !== tab);
    });
    history.replaceState(null, "", `#${tab}`);
    if (tab === "guestbook") void renderMessages();
  };
  tabs.forEach((button) =>
    button.addEventListener("click", () => setTab(button.dataset.tab as Tab)),
  );

  const setCount = (name: Tab, value: number, highlight = false) => {
    const badge = $(`[data-count='${name}']`);
    badge.textContent = String(value);
    badge.className = `badge badge-sm ${highlight && value > 0 ? "badge-warning" : "badge-ghost"}`;
  };
  const refreshMessageCount = async () => {
    try {
      setCount("guestbook", await countMessages("pending"), true);
    } catch {
      // the count is a nicety
    }
  };

  const reload = async () => {
    dataset = await getTrackerDataset();
    setCount("routines", dataset.slots.length);
    setCount("events", dataset.events.length);
    renderRoutines();
    renderEvents();
  };

  // ---- routines: toolbar ---------------------------------------------------
  const seasonButtons = Array.from(
    role("season-picker").querySelectorAll<HTMLButtonElement>("[data-season]"),
  );
  seasonButtons.forEach((button) =>
    button.addEventListener("click", () => {
      season = button.dataset.season as Season;
      renderRoutines();
    }),
  );
  const viewButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-view]"));
  viewButtons.forEach((button) =>
    button.addEventListener("click", () => {
      view = button.dataset.view as "week" | "list";
      renderRoutines();
    }),
  );
  role<HTMLInputElement>("routine-search").addEventListener("input", (event) => {
    search = (event.target as HTMLInputElement).value.trim().toLowerCase();
    renderRoutineList();
  });
  role("new-routine").addEventListener("click", () =>
    openRoutine(null, { seasons: [season] }),
  );

  const renderRoutines = () => {
    seasonButtons.forEach((button) => {
      const active = button.dataset.season === season;
      button.classList.toggle("btn-active", active);
      button.classList.toggle("btn-warning", active);
    });
    viewButtons.forEach((button) =>
      button.classList.toggle("btn-active", button.dataset.view === view),
    );
    role("week-view").classList.toggle("hidden", view !== "week");
    role("list-view").classList.toggle("hidden", view !== "list");
    if (view === "week") renderWeek();
    else renderRoutineList();
  };

  // ---- routines: week grid -------------------------------------------------
  const weekGrid = role("week-grid");
  const renderWeek = () => {
    const height = 24 * HOUR_PX;
    const hourLabels = Array.from({ length: 12 }, (_, index) => index * 2)
      .map(
        (hour) =>
          `<span class='absolute right-1 -translate-y-1/2 text-[10px] text-base-content/50' style='top:${hour * HOUR_PX}px'>${hour === 0 ? "" : `${String(hour).padStart(2, "0")}:00`}</span>`,
      )
      .join("");

    const columns = WEEK_ORDER.map((day) => {
      const slots = dataset.slots.filter(
        (slot) => slot.seasons.includes(season) && slot.days.includes(day),
      );
      const gaps = gapsOf(slots)
        .map(
          ([start, end]) => `
          <button type='button' class='absolute inset-x-0.5 rounded border border-dashed border-base-content/20 hover:border-warning hover:bg-warning/10 text-[10px] text-base-content/50 overflow-hidden'
            style='top:${(start / 60) * HOUR_PX}px;height:${((end - start) / 60) * HOUR_PX}px;background-image:repeating-linear-gradient(45deg,transparent 0 6px,color-mix(in oklab,var(--color-base-content) 6%,transparent) 6px 8px)'
            data-gap-day='${day}' data-gap-start='${start}' data-gap-end='${end}'
            title='Nothing planned ${timeRange({ startMinute: start, endMinute: end })}. Click to add a routine.'>
            ${end - start >= 60 ? "+ add" : ""}
          </button>`,
        )
        .join("");
      const blocks = layoutDay(slots)
        .map(({ slot, lane, lanes }) => {
          const top = (slot.startMinute / 60) * HOUR_PX;
          const blockHeight = Math.max(14, ((slot.endMinute - slot.startMinute) / 60) * HOUR_PX);
          const width = 100 / lanes;
          const tall = blockHeight >= 36;
          return `
            <button type='button' class='absolute rounded border-l-4 px-1 py-0.5 text-left overflow-hidden hover:brightness-125 focus-visible:outline-2 focus-visible:outline-warning ${colorFor(slot.id)} ${lanes > 1 ? "ring-1 ring-error/60" : ""}'
              style='top:${top + 1}px;height:${blockHeight - 2}px;left:calc(${lane * width}% + 2px);width:calc(${width}% - 4px)'
              data-routine-id='${escapeHtml(slot.id)}' data-day='${day}'
              title='${escapeHtml(`${slot.title}\n${timeRange(slot)} · ${describeDays(slot.days)} · ${describeSeasons(slot.seasons)}${lanes > 1 ? "\nOverlaps another routine: the shorter one is shown." : ""}`)}'>
              <span class='block text-[11px] leading-tight font-medium ${tall ? "line-clamp-2" : "truncate"}'>${escapeHtml(slot.title)}</span>
              ${tall ? `<span class='block text-[10px] opacity-70'>${timeRange(slot)}</span>` : ""}
            </button>`;
        })
        .join("");
      return `<div class='relative border-l border-base-300' style='height:${height}px'>${gaps}${blocks}</div>`;
    }).join("");

    const today = new Date().getDay();
    weekGrid.innerHTML = `
      <div class='grid grid-cols-[2.75rem_repeat(7,minmax(0,1fr))] sticky top-0 z-10 bg-base-100/90 backdrop-blur border-b border-base-300'>
        <span></span>
        ${WEEK_ORDER.map((day) => `<span class='text-center text-sm font-semibold py-1 ${day === today && getSeason(new Date()) === season ? "text-warning" : ""}'>${DAY_SHORT[day]}</span>`).join("")}
      </div>
      <div class='grid grid-cols-[2.75rem_repeat(7,minmax(0,1fr))]'
        style='background-image:repeating-linear-gradient(to bottom,color-mix(in oklab,var(--color-base-content) 8%,transparent) 0 1px,transparent 1px ${HOUR_PX}px)'>
        <div class='relative' style='height:${height}px'>${hourLabels}</div>
        ${columns}
      </div>`;
  };

  weekGrid.addEventListener("click", (event) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!target) return;
    if (target.dataset.routineId) {
      const slot = dataset.slots.find((item) => item.id === target.dataset.routineId);
      if (slot) openRoutine(slot, { context: { day: Number(target.dataset.day), season } });
      return;
    }
    if (target.dataset.gapDay) {
      const day = Number(target.dataset.gapDay);
      openRoutine(null, {
        seasons: [season],
        days: [day],
        startMinute: Number(target.dataset.gapStart),
        endMinute: Number(target.dataset.gapEnd),
      });
    }
  });

  // ---- routines: list ------------------------------------------------------
  const routineList = role("routine-list");
  const renderRoutineList = () => {
    const firstDay = (slot: Activity) =>
      Math.min(...slot.days.map((day) => WEEK_ORDER.indexOf(day)));
    const routines = dataset.slots
      .filter((slot) => slot.seasons.includes(season))
      .filter(
        (slot) =>
          !search ||
          slot.title.toLowerCase().includes(search) ||
          (slot.notes ?? "").toLowerCase().includes(search),
      )
      .sort((a, b) => firstDay(a) - firstDay(b) || a.startMinute - b.startMinute);

    if (routines.length === 0) {
      routineList.innerHTML = `<p class='text-base-content/70 py-4'>${
        search ? "No routine matches your search." : `Nothing planned in ${SEASON_LABELS[season].toLowerCase()} yet.`
      }</p>`;
      return;
    }
    routineList.innerHTML = routines
      .map(
        (slot) => `
        <div class='entry-row flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1 px-3 py-2 border-b border-base-300/60'>
          <span class='w-1.5 self-stretch rounded border-l-4 ${colorFor(slot.id)}'></span>
          <button type='button' class='grow text-left min-w-0' data-action='edit' data-id='${escapeHtml(slot.id)}'>
            <span class='block font-medium'>${escapeHtml(slot.title)}</span>
            <span class='flex flex-wrap gap-1 mt-1'>
              <span class='badge badge-sm badge-dash font-mono'>${timeRange(slot)}</span>
              <span class='badge badge-sm badge-outline'>${escapeHtml(describeDays(slot.days))}</span>
              <span class='badge badge-sm badge-outline'>${escapeHtml(describeSeasons(slot.seasons))}</span>
              ${slot.imageUrls?.length ? `<span class='badge badge-sm badge-ghost'>📷 ${slot.imageUrls.length}</span>` : ""}
            </span>
          </button>
          <div class='flex gap-1 shrink-0 ml-auto'>
            <button type='button' class='btn btn-xs btn-ghost' data-action='copy' data-id='${escapeHtml(slot.id)}'>Duplicate</button>
            <button type='button' class='btn btn-xs btn-ghost text-error' data-action='delete' data-id='${escapeHtml(slot.id)}'>Delete</button>
          </div>
        </div>`,
      )
      .join("");
  };

  routineList.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-action]");
    const slot = dataset.slots.find((item) => item.id === button?.dataset.id);
    if (!button || !slot) return;
    if (button.dataset.action === "edit") openRoutine(slot);
    if (button.dataset.action === "copy") openRoutine(slot, { asCopy: true });
    if (button.dataset.action === "delete") void removeRoutine(slot);
  });

  const removeRoutine = async (slot: Activity) => {
    if (!window.confirm(`Delete "${slot.title}" (${describeDays(slot.days)}, ${describeSeasons(slot.seasons)})?`)) {
      return false;
    }
    try {
      await deleteActivity(slot.id);
      toast("Routine deleted.");
      await reload();
      return true;
    } catch (error) {
      toast(`Could not delete: ${errorMessage(error)}`, "error");
      return false;
    }
  };

  // ---- routine dialog ------------------------------------------------------
  const routineDialog = role<HTMLDialogElement>("routine-dialog");
  const routineForm = role<HTMLFormElement>("routine-form");
  const routineMedia = createMediaEditor(role("routine-media"));
  const routineFields = {
    title: routineForm.elements.namedItem("title") as HTMLInputElement,
    start: routineForm.elements.namedItem("start") as HTMLInputElement,
    end: routineForm.elements.namedItem("end") as HTMLInputElement,
    notes: routineForm.elements.namedItem("notes") as HTMLTextAreaElement,
  };
  const dayChips = Array.from(role("day-chips").querySelectorAll<HTMLButtonElement>("[data-day]"));
  const seasonChips = Array.from(
    role("season-chips").querySelectorAll<HTMLButtonElement>("[data-season]"),
  );
  const routineError = role("routine-error");
  const routineOverlaps = role("routine-overlaps");
  const routineScope = role("routine-scope");
  const routineScopeText = role("routine-scope-text");
  const routineSplit = role<HTMLButtonElement>("routine-split");
  const routineDelete = role<HTMLButtonElement>("routine-delete");
  const routineCopy = role<HTMLButtonElement>("routine-copy");

  let editingRoutine: Activity | null = null;
  let routineContext: { day: number; season: Season } | null = null;
  let splitting = false;
  let copyingRoutineMedia = false;

  const setChip = (chip: HTMLButtonElement, pressed: boolean) => {
    chip.setAttribute("aria-pressed", String(pressed));
    chip.classList.toggle("btn-primary", pressed);
    chip.classList.toggle("btn-outline", !pressed);
  };
  const pressed = (chips: HTMLButtonElement[], key: "day" | "season") =>
    chips.filter((chip) => chip.getAttribute("aria-pressed") === "true").map((chip) => chip.dataset[key]!);
  const setDays = (days: number[]) =>
    dayChips.forEach((chip) => setChip(chip, days.includes(Number(chip.dataset.day))));
  const setSeasons = (seasons: Season[]) =>
    seasonChips.forEach((chip) => setChip(chip, seasons.includes(chip.dataset.season as Season)));

  dayChips.forEach((chip) =>
    chip.addEventListener("click", () => {
      setChip(chip, chip.getAttribute("aria-pressed") !== "true");
      updateOverlaps();
    }),
  );
  seasonChips.forEach((chip) =>
    chip.addEventListener("click", () => {
      setChip(chip, chip.getAttribute("aria-pressed") !== "true");
      updateOverlaps();
    }),
  );
  root.querySelectorAll<HTMLButtonElement>("[data-days]").forEach((button) =>
    button.addEventListener("click", () => {
      setDays(button.dataset.days ? button.dataset.days.split(",").map(Number) : []);
      updateOverlaps();
    }),
  );
  role("all-year").addEventListener("click", () => {
    setSeasons(SEASONS);
    updateOverlaps();
  });
  [routineFields.start, routineFields.end].forEach((input) =>
    input.addEventListener("input", updateOverlaps),
  );

  function readRoutine(): RoutineValues | string {
    const title = routineFields.title.value.trim();
    const startMinute = labelToMinutes(routineFields.start.value);
    let endMinute = labelToMinutes(routineFields.end.value);
    if (endMinute === 0) endMinute = 1440;
    const days = pressed(dayChips, "day").map(Number);
    const seasons = pressed(seasonChips, "season") as Season[];
    if (!title) return "Give it a title.";
    if (startMinute === null || endMinute === null) return "Set when it starts and ends.";
    if (endMinute <= startMinute) {
      return "It has to end after it starts. Routines can't cross midnight: split them in two.";
    }
    if (days.length === 0) return "Pick at least one day.";
    if (seasons.length === 0) return "Pick at least one season.";
    return {
      title,
      startMinute,
      endMinute,
      days: days.sort((a, b) => a - b),
      seasons: SEASONS.filter((item) => seasons.includes(item)),
      notes: routineFields.notes.value.trim() || undefined,
    };
  }

  function updateOverlaps() {
    const values = readRoutine();
    if (typeof values === "string") {
      routineOverlaps.classList.add("hidden");
      return;
    }
    const exclude = editingRoutine && !copyingRoutineMedia ? [editingRoutine.id] : [];
    const overlaps = overlapsOf(values, dataset.slots, exclude).filter(
      // when splitting, the original keeps every other day
      (slot) => !(splitting && editingRoutine && slot.id === editingRoutine.id),
    );
    if (overlaps.length === 0) {
      routineOverlaps.classList.add("hidden");
      return;
    }
    const length = values.endMinute - values.startMinute;
    const tie = overlaps.some((slot) => slot.endMinute - slot.startMinute === length);
    routineOverlaps.className = `text-sm rounded-md border px-3 py-2 ${tie ? "border-error/50 bg-error/10" : "border-warning/50 bg-warning/10"}`;
    routineOverlaps.innerHTML = `
      <p class='font-medium'>Overlaps ${overlaps.length === 1 ? "another routine" : `${overlaps.length} routines`}:</p>
      <ul class='list-disc ml-5'>
        ${overlaps
          .slice(0, 4)
          .map(
            (slot) =>
              `<li>${escapeHtml(slot.title)} <span class='text-base-content/60'>(${timeRange(slot)}, ${escapeHtml(describeDays(slot.days))})</span></li>`,
          )
          .join("")}
        ${overlaps.length > 4 ? `<li>…and ${overlaps.length - 4} more</li>` : ""}
      </ul>
      <p class='text-xs mt-1 text-base-content/70'>${
        tie
          ? "Some have the same length, so it's a toss-up which one shows. Adjust the times."
          : "That's fine: where they overlap, the shorter one is shown (handy for a lunch break inside a work block)."
      }</p>`;
  }

  function openRoutine(
    slot: Activity | null,
    options: {
      context?: { day: number; season: Season };
      asCopy?: boolean;
      seasons?: Season[];
      days?: number[];
      startMinute?: number;
      endMinute?: number;
    } = {},
  ) {
    editingRoutine = slot;
    copyingRoutineMedia = Boolean(options.asCopy);
    routineContext = options.context ?? null;
    splitting = false;
    routineForm.reset();
    routineError.textContent = "";

    const isEdit = Boolean(slot) && !options.asCopy;
    role("routine-dialog-title").textContent = isEdit
      ? "Edit routine"
      : options.asCopy
        ? "Duplicate routine"
        : "New routine";
    routineDelete.classList.toggle("hidden", !isEdit);
    routineCopy.classList.toggle("hidden", !isEdit);

    routineFields.title.value = slot?.title ?? "";
    routineFields.notes.value = slot?.notes ?? "";
    routineFields.start.value = minutesToLabel(slot?.startMinute ?? options.startMinute ?? 540);
    const end = slot?.endMinute ?? options.endMinute ?? (options.startMinute ?? 540) + 60;
    routineFields.end.value = end >= 1440 ? "00:00" : minutesToLabel(end);
    setDays(slot?.days ?? options.days ?? []);
    setSeasons(slot?.seasons ?? options.seasons ?? [season]);
    routineMedia.set(slot?.imageUrls ?? []);

    const occurrences = slot ? slot.days.length * slot.seasons.length : 0;
    if (isEdit && slot && occurrences > 1) {
      routineScope.classList.remove("hidden");
      routineScopeText.textContent = `Repeats ${describeDays(slot.days).toLowerCase()} · ${describeSeasons(slot.seasons).toLowerCase()}. Changes apply to every repeat.`;
      const context = routineContext;
      routineSplit.classList.toggle("hidden", !context);
      if (context) {
        routineSplit.textContent = `Change only ${DAY_NAMES[context.day]}s in ${SEASON_LABELS[context.season].toLowerCase()}`;
      }
    } else {
      routineScope.classList.add("hidden");
    }

    updateOverlaps();
    routineDialog.showModal();
    routineFields.title.focus();
  }

  routineSplit.addEventListener("click", () => {
    if (!editingRoutine || !routineContext) return;
    splitting = true;
    setDays([routineContext.day]);
    setSeasons([routineContext.season]);
    routineScopeText.textContent = `Only ${DAY_NAMES[routineContext.day]}s in ${SEASON_LABELS[routineContext.season].toLowerCase()}: saving takes them out of "${editingRoutine.title}" and keeps the rest as it is.`;
    routineSplit.classList.add("hidden");
    routineCopy.classList.add("hidden");
    routineDelete.classList.add("hidden");
    updateOverlaps();
    routineFields.title.focus();
  });

  /** Takes one (day, season) out of a routine that has more occurrences. */
  const removeOccurrence = async (slot: Activity, day: number, which: Season) => {
    const ownMedia: MediaItem[] = (slot.imageUrls ?? []).map((url) => ({ kind: "url", url }));
    if (slot.days.length > 1) {
      await saveActivity({ ...slot, days: slot.days.filter((item) => item !== day) }, ownMedia);
      if (slot.seasons.length > 1) {
        await saveActivity(
          { ...slot, id: undefined, days: [day], seasons: slot.seasons.filter((item) => item !== which) },
          await copyItems(ownMedia),
        );
      }
    } else {
      await saveActivity({ ...slot, seasons: slot.seasons.filter((item) => item !== which) }, ownMedia);
    }
  };

  const submitRoutine = async (asCopy: boolean) => {
    const values = readRoutine();
    if (typeof values === "string") {
      routineError.textContent = values;
      return;
    }
    const buttons = routineForm.querySelectorAll<HTMLButtonElement>("button");
    buttons.forEach((button) => (button.disabled = true));
    try {
      if (splitting && editingRoutine && routineContext) {
        await saveActivity(values, await routineMedia.itemsForCopy());
        await removeOccurrence(editingRoutine, routineContext.day, routineContext.season);
        toast(`Saved. ${DAY_NAMES[routineContext.day]}s in ${SEASON_LABELS[routineContext.season].toLowerCase()} now have their own routine.`);
      } else if (asCopy || copyingRoutineMedia || !editingRoutine) {
        const media =
          asCopy || copyingRoutineMedia ? await routineMedia.itemsForCopy() : routineMedia.items();
        await saveActivity(values, media);
        toast(asCopy || copyingRoutineMedia ? "Copy saved." : "Routine added.");
      } else {
        await saveActivity({ ...values, id: editingRoutine.id }, routineMedia.items());
        toast("Routine saved.");
      }
      routineDialog.close();
      if (!values.seasons.includes(season)) season = values.seasons[0];
      await reload();
    } catch (error) {
      routineError.textContent = `Could not save: ${errorMessage(error)}`;
    } finally {
      buttons.forEach((button) => (button.disabled = false));
    }
  };

  routineForm.addEventListener("submit", (event) => {
    event.preventDefault();
    void submitRoutine(false);
  });
  routineCopy.addEventListener("click", () => void submitRoutine(true));
  routineDelete.addEventListener("click", async () => {
    if (editingRoutine && (await removeRoutine(editingRoutine))) routineDialog.close();
  });

  // ---- events: list --------------------------------------------------------
  const eventList = role("event-list");
  role("new-event").addEventListener("click", () => openEvent(null));

  const describeEvent = (event: SpecialEvent, range: { start: Date; end: Date }) => {
    const date = (value: Date) =>
      value.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
    const time = (value: Date) => value.toTimeString().slice(0, 5);
    if (event.allDay) {
      const last = addDays(range.end, -1);
      return toLocalDateValue(last) === toLocalDateValue(range.start)
        ? `${date(range.start)} · all day`
        : `${date(range.start)} → ${date(last)} · all day`;
    }
    const lastMoment = new Date(range.end.getTime() - 60000);
    return toLocalDateValue(range.start) === toLocalDateValue(lastMoment)
      ? `${date(range.start)} · ${time(range.start)}–${event.endAt ? time(range.end) : "end of day"}`
      : `${date(range.start)} ${time(range.start)} → ${date(range.end)} ${time(range.end)}`;
  };

  const renderEvents = () => {
    const now = new Date();
    const items = dataset.events
      .map((event) => ({ event, range: eventRange(event) }))
      .filter((item): item is { event: SpecialEvent; range: { start: Date; end: Date } } => !!item.range);
    const upcoming = items
      .filter((item) => item.range.end > now)
      .sort((a, b) => a.range.start.getTime() - b.range.start.getTime());
    const past = items
      .filter((item) => item.range.end <= now)
      .sort((a, b) => b.range.start.getTime() - a.range.start.getTime());

    const row = ({ event, range }: (typeof items)[number]) => {
      const happening = range.start <= now && now < range.end;
      return `
        <div class='entry-row flex items-center gap-3 px-3 py-3 border-b border-base-300/60'>
          <div class='w-14 shrink-0 text-center rounded-md border border-base-300 py-1'>
            <div class='text-xs uppercase text-base-content/60'>${escapeHtml(range.start.toLocaleDateString(undefined, { month: "short" }))}</div>
            <div class='text-xl font-bold leading-none'>${range.start.getDate()}</div>
          </div>
          ${event.imageUrls?.[0] ? `<img src='${escapeHtml(event.imageUrls[0])}' alt='' class='hidden sm:block w-12 h-12 rounded object-cover shrink-0' loading='lazy' />` : ""}
          <button type='button' class='grow text-left min-w-0' data-action='edit' data-id='${escapeHtml(event.id)}'>
            <span class='block font-medium'>${escapeHtml(event.title)}</span>
            <span class='block text-sm text-base-content/70'>${escapeHtml(describeEvent(event, range))}</span>
            ${happening ? "<span class='badge badge-sm badge-warning mt-1'>Happening now</span>" : ""}
          </button>
          <div class='flex flex-col sm:flex-row gap-1 shrink-0'>
            <button type='button' class='btn btn-xs btn-ghost' data-action='copy' data-id='${escapeHtml(event.id)}'>Duplicate</button>
            <button type='button' class='btn btn-xs btn-ghost text-error' data-action='delete' data-id='${escapeHtml(event.id)}'>Delete</button>
          </div>
        </div>`;
    };

    eventList.innerHTML = `
      ${upcoming.length ? upcoming.map(row).join("") : "<p class='text-base-content/70 py-4'>No upcoming events. Plan a surprise!</p>"}
      ${
        past.length
          ? `<details class='mt-4'>
               <summary class='cursor-pointer text-sm uppercase tracking-wide text-base-content/60 py-2'>Past events (${past.length})</summary>
               <div class='opacity-80'>${past.map(row).join("")}</div>
             </details>`
          : ""
      }`;
  };

  eventList.addEventListener("click", async (click) => {
    const button = (click.target as HTMLElement).closest<HTMLButtonElement>("[data-action]");
    const event = dataset.events.find((item) => item.id === button?.dataset.id);
    if (!button || !event) return;
    if (button.dataset.action === "edit") openEvent(event);
    if (button.dataset.action === "copy") openEvent(event, true);
    if (button.dataset.action === "delete") void removeEvent(event);
  });

  const removeEvent = async (event: SpecialEvent) => {
    if (!window.confirm(`Delete "${event.title}"?`)) return false;
    try {
      await deleteSpecialEvent(event.id);
      toast("Event deleted.");
      await reload();
      return true;
    } catch (error) {
      toast(`Could not delete: ${errorMessage(error)}`, "error");
      return false;
    }
  };

  // ---- event dialog --------------------------------------------------------
  const eventDialog = role<HTMLDialogElement>("event-dialog");
  const eventForm = role<HTMLFormElement>("event-form");
  const eventMedia = createMediaEditor(role("event-media"));
  const eventFields = {
    title: eventForm.elements.namedItem("title") as HTMLInputElement,
    allDay: eventForm.elements.namedItem("allDay") as HTMLInputElement,
    start: eventForm.elements.namedItem("start") as HTMLInputElement,
    end: eventForm.elements.namedItem("end") as HTMLInputElement,
    notes: eventForm.elements.namedItem("notes") as HTMLTextAreaElement,
  };
  const eventError = role("event-error");
  const eventOverrides = role("event-overrides");
  const eventDelete = role<HTMLButtonElement>("event-delete");
  const eventCopy = role<HTMLButtonElement>("event-copy");
  let editingEvent: SpecialEvent | null = null;
  let copyingEventMedia = false;
  let lastStart: Date | null = null;

  const applyAllDay = (allDay: boolean) => {
    eventFields.start.type = allDay ? "date" : "datetime-local";
    eventFields.end.type = allDay ? "date" : "datetime-local";
    role("event-end-label").textContent = allDay ? "Last day" : "Ends";
  };

  /** The form as [start, end) local times. */
  const readEventRange = (): { start: Date; end: Date | null } | null => {
    const allDay = eventFields.allDay.checked;
    const start = parseLocal(eventFields.start.value);
    if (!start) return null;
    const endValue = parseLocal(eventFields.end.value);
    if (allDay) {
      return { start, end: addDays(endValue && endValue >= start ? endValue : start, 1) };
    }
    return { start, end: endValue };
  };

  const updateEventOverrides = () => {
    const range = readEventRange();
    if (!range) {
      eventOverrides.textContent = "";
      return;
    }
    const end = range.end ?? addDays(new Date(range.start.getFullYear(), range.start.getMonth(), range.start.getDate()), 1);
    const day = new Date(range.start);
    day.setHours(0, 0, 0, 0);
    const startMinute = range.start.getHours() * 60 + range.start.getMinutes();
    const sameDay = toLocalDateValue(end) === toLocalDateValue(range.start);
    const endMinute = sameDay ? end.getHours() * 60 + end.getMinutes() : 1440;
    const hidden = routinesOn(day, dataset.slots)
      .filter((slot) => slot.startMinute < endMinute && startMinute < slot.endMinute)
      .sort((a, b) => a.startMinute - b.startMinute);
    const days = Math.ceil((end.getTime() - day.getTime()) / 86400000);
    eventOverrides.innerHTML = hidden.length
      ? `On the tracker it replaces: ${hidden.map((slot) => `<span class='badge badge-sm badge-outline'>${escapeHtml(slot.title)}</span>`).join(" ")}${days > 1 ? ` <span class='text-base-content/60'>(first day; ${days} days in total)</span>` : ""}`
      : "Nothing else is planned then.";
  };

  eventFields.allDay.addEventListener("change", () => {
    const range = readEventRange();
    const allDay = eventFields.allDay.checked;
    applyAllDay(allDay);
    if (range) {
      if (allDay) {
        eventFields.start.value = toLocalDateValue(range.start);
        eventFields.end.value = range.end ? toLocalDateValue(new Date(range.end.getTime() - 60000)) : "";
      } else {
        const start = new Date(range.start);
        start.setHours(9, 0, 0, 0);
        eventFields.start.value = toLocalDateTimeValue(start);
        eventFields.end.value = toLocalDateTimeValue(new Date(start.getTime() + 3600000));
      }
    }
    lastStart = parseLocal(eventFields.start.value);
    updateEventOverrides();
  });

  // moving the start keeps the duration
  eventFields.start.addEventListener("change", () => {
    const start = parseLocal(eventFields.start.value);
    const end = parseLocal(eventFields.end.value);
    if (start && lastStart && end) {
      eventFields.end.value = (eventFields.allDay.checked ? toLocalDateValue : toLocalDateTimeValue)(
        new Date(end.getTime() + (start.getTime() - lastStart.getTime())),
      );
    } else if (start && !eventFields.end.value && !eventFields.allDay.checked) {
      eventFields.end.value = toLocalDateTimeValue(new Date(start.getTime() + 3600000));
    }
    lastStart = start;
    updateEventOverrides();
  });
  eventFields.end.addEventListener("change", updateEventOverrides);

  function openEvent(event: SpecialEvent | null, asCopy = false) {
    editingEvent = event;
    copyingEventMedia = asCopy;
    eventForm.reset();
    eventError.textContent = "";
    const isEdit = Boolean(event) && !asCopy;
    role("event-dialog-title").textContent = isEdit ? "Edit event" : asCopy ? "Duplicate event" : "New event";
    eventDelete.classList.toggle("hidden", !isEdit);
    eventCopy.classList.toggle("hidden", !isEdit);

    const range = event ? eventRange(event) : null;
    const allDay = Boolean(event?.allDay);
    eventFields.allDay.checked = allDay;
    applyAllDay(allDay);
    eventFields.title.value = event?.title ?? "";
    eventFields.notes.value = event?.notes ?? "";
    if (range && event) {
      eventFields.start.value = allDay ? toLocalDateValue(range.start) : toLocalDateTimeValue(range.start);
      eventFields.end.value = allDay
        ? toLocalDateValue(addDays(range.end, -1))
        : event.endAt
          ? toLocalDateTimeValue(range.end)
          : "";
    } else {
      const start = new Date();
      start.setHours(start.getHours() + 1, 0, 0, 0);
      eventFields.start.value = toLocalDateTimeValue(start);
      eventFields.end.value = toLocalDateTimeValue(new Date(start.getTime() + 3600000));
    }
    lastStart = parseLocal(eventFields.start.value);
    eventMedia.set(event?.imageUrls ?? []);
    updateEventOverrides();
    eventDialog.showModal();
    eventFields.title.focus();
  }

  const readEvent = (): EventValues | string => {
    const title = eventFields.title.value.trim();
    if (!title) return "Give it a title.";
    const range = readEventRange();
    if (!range) return "Set when it starts.";
    if (range.end && range.end <= range.start) return "It has to end after it starts.";
    const allDay = eventFields.allDay.checked;
    return {
      title,
      allDay,
      startAt: toLocalDateTimeValue(range.start),
      endAt: range.end ? toLocalDateTimeValue(range.end) : undefined,
      notes: eventFields.notes.value.trim() || undefined,
    };
  };

  const submitEvent = async (asCopy: boolean) => {
    const values = readEvent();
    if (typeof values === "string") {
      eventError.textContent = values;
      return;
    }
    const buttons = eventForm.querySelectorAll<HTMLButtonElement>("button");
    buttons.forEach((button) => (button.disabled = true));
    try {
      const copying = asCopy || copyingEventMedia;
      await saveSpecialEvent(
        { ...values, id: copying ? undefined : editingEvent?.id },
        copying ? await eventMedia.itemsForCopy() : eventMedia.items(),
      );
      toast(copying ? "Copy saved." : editingEvent ? "Event saved." : "Event added. 🎉");
      eventDialog.close();
      await reload();
    } catch (error) {
      eventError.textContent = `Could not save: ${errorMessage(error)}`;
    } finally {
      buttons.forEach((button) => (button.disabled = false));
    }
  };

  eventForm.addEventListener("submit", (event) => {
    event.preventDefault();
    void submitEvent(false);
  });
  eventCopy.addEventListener("click", () => void submitEvent(true));
  eventDelete.addEventListener("click", async () => {
    if (editingEvent && (await removeEvent(editingEvent))) eventDialog.close();
  });

  root.querySelectorAll<HTMLButtonElement>("dialog [data-close]").forEach((button) =>
    button.addEventListener("click", () => button.closest("dialog")?.close()),
  );

  // ---- guestbook -----------------------------------------------------------
  const messageList = role("message-list");
  const approveAll = role<HTMLButtonElement>("approve-all");
  const statusButtons = Array.from(
    role("message-filter").querySelectorAll<HTMLButtonElement>("[data-status]"),
  );
  statusButtons.forEach((button) =>
    button.addEventListener("click", () => {
      messageStatus = button.dataset.status as MessageStatus;
      void renderMessages();
    }),
  );

  let messages: GuestbookMessage[] = [];
  const ACTIONS: Record<MessageStatus, [string, string, string][]> = {
    pending: [
      ["approved", "Approve", "btn-success"],
      ["rejected", "Reject", "btn-error btn-outline"],
    ],
    approved: [["rejected", "Unpublish", "btn-ghost"]],
    rejected: [["approved", "Approve", "btn-ghost"]],
  };

  async function renderMessages() {
    statusButtons.forEach((button) =>
      button.classList.toggle("btn-active", button.dataset.status === messageStatus),
    );
    try {
      messages = await listMessages(messageStatus);
    } catch (error) {
      messageList.innerHTML = `<p class='text-error'>Could not load messages: ${escapeHtml(errorMessage(error))}</p>`;
      return;
    }
    approveAll.classList.toggle("hidden", messageStatus !== "pending" || messages.length < 2);
    void refreshMessageCount();
    if (messages.length === 0) {
      messageList.innerHTML = `<p class='text-base-content/70 py-4'>${
        messageStatus === "pending" ? "All caught up. 🎉" : `No ${messageStatus} messages.`
      }</p>`;
      return;
    }
    messageList.innerHTML = messages
      .map(
        (message) => `
        <article class='entry-row px-3 py-3 border-b border-base-300/60 space-y-2'>
          <div class='flex flex-wrap items-baseline justify-between gap-2'>
            <h3 class='font-bold text-lg'>${escapeHtml(message.authorName)}</h3>
            <span class='badge badge-dash'>${escapeHtml(new Date(message.createdAt).toLocaleString())}</span>
          </div>
          <p class='text-xs text-base-content/60'>Account: ${escapeHtml(message.posterDisplayName || "—")}${message.authorEmail ? ` · ${escapeHtml(message.authorEmail)}` : ""}</p>
          <p class='whitespace-pre-line'>${escapeHtml(message.text)}</p>
          <div class='flex flex-wrap gap-2'>
            ${ACTIONS[message.status]
              .map(
                ([status, label, style]) =>
                  `<button type='button' class='btn btn-sm ${style}' data-moderate='${status}' data-id='${escapeHtml(message.id)}'>${label}</button>`,
              )
              .join("")}
            <button type='button' class='btn btn-sm btn-ghost text-error ml-auto' data-delete data-id='${escapeHtml(message.id)}'>Delete</button>
          </div>
        </article>`,
      )
      .join("");
  }

  messageList.addEventListener("click", async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-id]");
    const id = button?.dataset.id;
    if (!button || !id) return;
    button.disabled = true;
    try {
      if (button.hasAttribute("data-delete")) {
        if (!window.confirm("Delete this message for good?")) return;
        await deleteMessage(id);
        toast("Message deleted.");
      } else {
        const status = button.dataset.moderate as MessageStatus;
        await moderateMessage(id, status);
        toast(status === "approved" ? "Approved: it's on the wall." : "Hidden from the wall.");
      }
      await renderMessages();
    } catch (error) {
      toast(`Could not update the message: ${errorMessage(error)}`, "error");
    } finally {
      button.disabled = false;
    }
  });

  approveAll.addEventListener("click", async () => {
    if (!window.confirm(`Approve all ${messages.length} pending messages?`)) return;
    try {
      await Promise.all(messages.map((message) => moderateMessage(message.id, "approved")));
      toast("All approved.");
    } catch (error) {
      toast(`Some messages could not be approved: ${errorMessage(error)}`, "error");
    }
    await renderMessages();
  });

  // ---- start ---------------------------------------------------------------
  const hash = window.location.hash.slice(1);
  setTab((["routines", "events", "guestbook"] as Tab[]).includes(hash as Tab) ? (hash as Tab) : "routines");
  await reload();
  void refreshMessageCount();
}

