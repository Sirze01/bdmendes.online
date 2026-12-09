import type { MediaItem } from "./store";
import { escapeHtml } from "./util";

export interface MediaEditor {
  set(urls: string[]): void;
  items(): MediaItem[];
  /**
   * Items for a new record: files stored on PocketBase are downloaded and
   * re-uploaded, so the copy does not depend on the original record.
   */
  itemsForCopy(): Promise<MediaItem[]>;
}

function isStoredFile(url: string): boolean {
  try {
    return new URL(url, window.location.href).pathname.includes("/api/files/");
  } catch {
    return false;
  }
}

/** Downloads stored PocketBase files so they can be uploaded to another record. */
export async function copyItems(items: MediaItem[]): Promise<MediaItem[]> {
  return Promise.all(
    items.map(async (item): Promise<MediaItem> => {
      if (item.kind !== "url" || !isStoredFile(item.url)) return item;
      const response = await fetch(item.url);
      if (!response.ok) return item;
      const blob = await response.blob();
      const name = decodeURIComponent(new URL(item.url).pathname.split("/").pop() ?? "photo");
      return { kind: "file", file: new File([blob], name, { type: blob.type }) };
    }),
  );
}

export function createMediaEditor(root: HTMLElement): MediaEditor {
  let items: MediaItem[] = [];
  const previews = new Map<File, string>();

  root.innerHTML = `
    <div class='space-y-2'>
      <div class='flex items-baseline justify-between gap-2'>
        <span class='text-sm font-medium'>Photos <span class='font-normal text-base-content/60'>(optional, first one is the cover)</span></span>
      </div>
      <div class='grid grid-cols-3 sm:grid-cols-5 gap-2' data-media-grid></div>
      <div class='flex flex-col sm:flex-row gap-2'>
        <label class='btn btn-sm btn-outline'>
          Upload photos
          <input type='file' accept='image/jpeg,image/png,image/webp,image/gif' multiple class='hidden' data-media-file />
        </label>
        <div class='join grow'>
          <input type='url' class='input input-sm join-item grow' placeholder='…or paste an image URL' data-media-url />
          <button type='button' class='btn btn-sm join-item' data-media-add-url>Add</button>
        </div>
      </div>
    </div>`;

  const grid = root.querySelector<HTMLElement>("[data-media-grid]")!;
  const fileInput = root.querySelector<HTMLInputElement>("[data-media-file]")!;
  const urlInput = root.querySelector<HTMLInputElement>("[data-media-url]")!;
  const addUrlButton = root.querySelector<HTMLButtonElement>("[data-media-add-url]")!;

  const previewOf = (item: MediaItem): string => {
    if (item.kind === "url") return item.url;
    let url = previews.get(item.file);
    if (!url) {
      url = URL.createObjectURL(item.file);
      previews.set(item.file, url);
    }
    return url;
  };

  const render = () => {
    if (items.length === 0) {
      grid.innerHTML =
        "<p class='col-span-full text-xs text-base-content/60'>No photos.</p>";
      return;
    }
    grid.innerHTML = items
      .map(
        (item, index) => `
        <div class='relative group rounded-md overflow-hidden border border-base-300 aspect-square bg-base-200'>
          <img src='${escapeHtml(previewOf(item))}' alt='' class='w-full h-full object-cover' />
          ${index === 0 ? "<span class='badge badge-xs badge-warning absolute top-1 left-1'>cover</span>" : ""}
          ${item.kind === "file" ? "<span class='badge badge-xs absolute bottom-1 left-1'>new</span>" : ""}
          <div class='absolute top-1 right-1 flex gap-0.5'>
            <button type='button' class='btn btn-xs btn-square' data-move='-1' data-index='${index}' aria-label='Move earlier' ${index === 0 ? "disabled" : ""}>‹</button>
            <button type='button' class='btn btn-xs btn-square' data-move='1' data-index='${index}' aria-label='Move later' ${index === items.length - 1 ? "disabled" : ""}>›</button>
            <button type='button' class='btn btn-xs btn-square btn-error' data-remove data-index='${index}' aria-label='Remove photo'>✕</button>
          </div>
        </div>`,
      )
      .join("");
  };

  grid.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-index]");
    if (!button) return;
    const index = Number(button.dataset.index);
    if (button.hasAttribute("data-remove")) {
      items.splice(index, 1);
    } else {
      const target = index + Number(button.dataset.move);
      if (target < 0 || target >= items.length) return;
      [items[index], items[target]] = [items[target], items[index]];
    }
    render();
  });

  fileInput.addEventListener("change", () => {
    Array.from(fileInput.files ?? []).forEach((file) => {
      if (file.size > 0) items.push({ kind: "file", file });
    });
    fileInput.value = "";
    render();
  });

  const addUrl = () => {
    const url = urlInput.value.trim();
    if (!url) return;
    items.push({ kind: "url", url });
    urlInput.value = "";
    render();
  };
  addUrlButton.addEventListener("click", addUrl);
  urlInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    addUrl();
  });

  return {
    set(urls) {
      previews.forEach((url) => URL.revokeObjectURL(url));
      previews.clear();
      items = urls.map((url) => ({ kind: "url", url }));
      urlInput.value = "";
      render();
    },
    items: () => [...items],
    itemsForCopy: () => copyItems(items),
  };
}
