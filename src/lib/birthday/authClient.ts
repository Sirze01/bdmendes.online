import { getAuthLabel, isAuthenticated } from "./authState";
import { listOAuthProviders } from "./store";
import { getPocketBase } from "./util";

/**
 * Wires the [data-oauth-provider] buttons inside `root`, showing only the
 * providers enabled on the server.
 */
export function mountOAuthButtons(
  root: HTMLElement,
  onStatus: (message: string) => void,
): void {
  const pb = getPocketBase();
  const buttons = Array.from(
    root.querySelectorAll<HTMLButtonElement>("[data-oauth-provider]"),
  );
  const none = root.querySelector<HTMLElement>("[data-role='oauth-none']");

  void listOAuthProviders().then((enabled) => {
    buttons.forEach((button) => {
      button.classList.toggle(
        "hidden",
        !enabled.includes(button.dataset.oauthProvider ?? ""),
      );
    });
    none?.classList.toggle("hidden", enabled.length > 0);
  });

  buttons.forEach((button) => {
    button.addEventListener("click", async () => {
      const provider = button.dataset.oauthProvider;
      if (!provider) return;
      buttons.forEach((item) => (item.disabled = true));
      onStatus("Opening sign-in window…");
      try {
        await pb.collection("users").authWithOAuth2({ provider });
        onStatus("");
      } catch (error) {
        onStatus(`Sign-in failed: ${(error as Error).message}`);
      } finally {
        buttons.forEach((item) => (item.disabled = false));
      }
    });
  });
}

export function mountAuthPanel(root: Element | null): void {
  if (!(root instanceof HTMLElement)) return;

  const status = root.querySelector<HTMLElement>("[data-role='auth-status']");
  const signedIn = root.querySelector<HTMLElement>("[data-role='signed-in']");
  const signedOut = root.querySelector<HTMLElement>("[data-role='signed-out']");
  const signedInLabel = root.querySelector<HTMLElement>("[data-role='signed-in-label']");
  const logout = root.querySelector<HTMLButtonElement>("[data-role='logout']");
  const form = root.querySelector<HTMLFormElement>("[data-role='password-login-form']");
  if (!status || !signedIn || !signedOut || !signedInLabel || !logout || !form) return;

  const pb = getPocketBase();
  const redirect = new URLSearchParams(window.location.search).get("redirect");

  const update = () => {
    const loggedIn = isAuthenticated(pb);
    signedIn.classList.toggle("hidden", !loggedIn);
    signedOut.classList.toggle("hidden", loggedIn);
    signedInLabel.textContent = getAuthLabel(pb) ?? "";
    if (loggedIn && redirect?.startsWith("/") && !redirect.startsWith("//")) {
      window.location.href = redirect;
    }
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    const submit = form.querySelector<HTMLButtonElement>("button[type='submit']");
    if (submit) submit.disabled = true;
    status.textContent = "Signing in…";
    try {
      await pb.collection("users").authWithPassword(email, password);
      form.reset();
      status.textContent = "";
    } catch (error) {
      status.textContent = `Sign-in failed: ${(error as Error).message}`;
    } finally {
      if (submit) submit.disabled = false;
    }
  });

  logout.addEventListener("click", () => pb.authStore.clear());
  mountOAuthButtons(signedOut, (message) => {
    status.textContent = message;
  });
  pb.authStore.onChange(update);
  update();
}
