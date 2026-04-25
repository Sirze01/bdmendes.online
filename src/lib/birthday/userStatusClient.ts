import PocketBase from "pocketbase";
import { getAuthEmail, getAuthLabel, isAuthenticated } from "./authState";

function getPocketBase(): PocketBase {
  const url =
    import.meta.env.PUBLIC_POCKETBASE_URL ||
    (typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:8090");
  return new PocketBase(url);
}

function syncSidebarAdminItem(canViewAdmin: boolean) {
  const menu = document.querySelector<HTMLElement>(
    "[data-role='sidebar-menu']",
  );
  if (!menu) return;

  const existingItem = menu.querySelector<HTMLLIElement>(
    "[data-role='sidebar-admin-item']",
  );

  if (!canViewAdmin) {
    existingItem?.remove();
    return;
  }

  if (existingItem) return;

  const item = document.createElement("li");
  item.setAttribute("data-role", "sidebar-admin-item");

  const link = document.createElement("a");
  link.id = "admin";
  link.href = "/admin";
  link.className = `py-2.5 text-base${window.location.pathname.startsWith("/admin") ? " menu-active" : ""}`;
  link.textContent = "Admin";

  item.appendChild(link);
  menu.appendChild(item);
}

function canAccessAdmin(pb: PocketBase): boolean {
  if (!pb.authStore.isValid || !pb.authStore.record) return false;

  const record = pb.authStore.record as Record<string, unknown>;
  const role = typeof record.role === "string" ? record.role : "";
  const collectionName =
    typeof record.collectionName === "string" ? record.collectionName : "";

  return role === "admin" || collectionName === "_superusers";
}

function setLoggedOut(link: HTMLAnchorElement) {
  const dot = link.querySelector<HTMLElement>("[data-role='sidebar-user-dot']");
  const label = link.querySelector<HTMLElement>(
    "[data-role='sidebar-user-label']",
  );
  const action = link.querySelector<HTMLElement>(
    "[data-role='sidebar-user-action']",
  );
  if (dot) dot.className = "size-2 rounded-full bg-error";
  if (label) label.textContent = "Not logged in";
  if (action) action.textContent = "Login";
  link.href = `/auth?redirect=${encodeURIComponent(window.location.pathname + window.location.search + window.location.hash)}`;
}

function setLoggedIn(link: HTMLAnchorElement, authLabel: string) {
  const dot = link.querySelector<HTMLElement>("[data-role='sidebar-user-dot']");
  const labelElement = link.querySelector<HTMLElement>(
    "[data-role='sidebar-user-label']",
  );
  const action = link.querySelector<HTMLElement>(
    "[data-role='sidebar-user-action']",
  );
  if (dot) dot.className = "size-2 rounded-full bg-success";
  if (labelElement) labelElement.textContent = authLabel;
  if (action) action.textContent = "Logout";
  link.href = "#";
}

export function mountSidebarUserItem(link: Element | null): void {
  if (!(link instanceof HTMLAnchorElement)) return;

  const pb = getPocketBase();

  const syncStatus = () => {
    const authLabel = getAuthLabel(pb);
    if (isAuthenticated(pb) && authLabel) {
      const email = getAuthEmail(pb);
      localStorage.setItem("birthday.auth.userIdentity", email ?? authLabel);
      setLoggedIn(link, authLabel);
      syncSidebarAdminItem(canAccessAdmin(pb));
      return;
    }

    localStorage.removeItem("birthday.auth.userIdentity");
    setLoggedOut(link);
    syncSidebarAdminItem(false);
  };

  link.addEventListener("click", (event) => {
    if (!isAuthenticated(pb)) return;
    event.preventDefault();
    pb.authStore.clear();
    localStorage.removeItem("birthday.auth.userIdentity");
    syncStatus();
  });

  pb.authStore.onChange(() => {
    syncStatus();
  });

  syncStatus();
}
