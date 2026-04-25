import PocketBase from "pocketbase";

type AuthStoreLike = {
  isValid: boolean;
  token?: string;
  record?: unknown;
  model?: unknown;
};

type AuthRecord = Record<string, unknown>;

function getAuthStore(pb: PocketBase): AuthStoreLike {
  return pb.authStore as unknown as AuthStoreLike;
}

function getAuthRecord(pb: PocketBase): AuthRecord | null {
  const store = getAuthStore(pb);
  const record = store.model ?? store.record;
  if (!record || typeof record !== "object") return null;
  return record as AuthRecord;
}

export function isAuthenticated(pb: PocketBase): boolean {
  const store = getAuthStore(pb);
  return store.isValid && Boolean(store.token);
}

export function getAuthLabel(pb: PocketBase): string | null {
  if (!isAuthenticated(pb)) return null;

  const record = getAuthRecord(pb);
  if (!record) return "Signed in";

  const label =
    (typeof record.displayName === "string" && record.displayName.trim()) ||
    (typeof record.name === "string" && record.name.trim()) ||
    (typeof record.username === "string" && record.username.trim()) ||
    (typeof record.email === "string" && record.email.trim()) ||
    (typeof record.id === "string" && record.id.trim()) ||
    "Signed in";

  return label;
}

export function getAuthEmail(pb: PocketBase): string | null {
  const record = getAuthRecord(pb);
  if (!record || typeof record.email !== "string") return null;

  const email = record.email.trim();
  return email || null;
}
