import PocketBase from "pocketbase";

const AUTH_EMAIL_KEY = "birthday.auth.userEmail";

function getPocketBase(): PocketBase {
  const url = import.meta.env.PUBLIC_POCKETBASE_URL || "http://127.0.0.1:8090";
  return new PocketBase(url);
}

function setLoggedOut(link: HTMLAnchorElement) {
  const dot = link.querySelector<HTMLElement>("[data-role='sidebar-user-dot']");
  const label = link.querySelector<HTMLElement>("[data-role='sidebar-user-label']");
  if (dot) dot.className = "size-2 rounded-full bg-error";
  if (label) label.textContent = "Not logged in";
}

function setLoggedIn(link: HTMLAnchorElement, email: string) {
  const dot = link.querySelector<HTMLElement>("[data-role='sidebar-user-dot']");
  const label = link.querySelector<HTMLElement>("[data-role='sidebar-user-label']");
  if (dot) dot.className = "size-2 rounded-full bg-success";
  if (label) label.textContent = email;
}

export function mountSidebarUserItem(link: Element | null): void {
  if (!(link instanceof HTMLAnchorElement)) return;

  const pb = getPocketBase();
  if (pb.authStore.isValid && pb.authStore.record?.email) {
    const email = String(pb.authStore.record.email);
    localStorage.setItem(AUTH_EMAIL_KEY, email);
    setLoggedIn(link, email);
    return;
  }

  const email = localStorage.getItem(AUTH_EMAIL_KEY);
  if (email) {
    setLoggedIn(link, email);
    return;
  }

  setLoggedOut(link);
}
