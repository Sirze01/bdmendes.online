import PocketBase from "pocketbase";

const AUTH_EMAIL_KEY = "birthday.auth.userEmail";

function getPocketBase(): PocketBase {
  const url = import.meta.env.PUBLIC_POCKETBASE_URL || "http://127.0.0.1:8090";
  return new PocketBase(url);
}

export function mountAuthPanel(root: Element | null): void {
  if (!root) return;

  const status = root.querySelector<HTMLElement>("[data-role='auth-status']");
  const passwordLoginForm = root.querySelector<HTMLFormElement>(
    "[data-role='password-login-form']",
  );
  const passwordEmailInput = root.querySelector<HTMLInputElement>(
    "[data-role='password-login-email']",
  );
  const passwordInput = root.querySelector<HTMLInputElement>(
    "[data-role='password-login-password']",
  );
  const passwordLoginSubmit = root.querySelector<HTMLButtonElement>(
    "[data-role='password-login-submit']",
  );
  const oauthGithubButton = root.querySelector<HTMLButtonElement>(
    "[data-role='oauth-github']",
  );
  const oauthGoogleButton = root.querySelector<HTMLButtonElement>(
    "[data-role='oauth-google']",
  );
  const oauthDiscordButton = root.querySelector<HTMLButtonElement>(
    "[data-role='oauth-discord']",
  );
  const oauthInstagramButton = root.querySelector<HTMLButtonElement>(
    "[data-role='oauth-instagram']",
  );

  if (
    !status ||
    !passwordLoginForm ||
    !passwordEmailInput ||
    !passwordInput ||
    !passwordLoginSubmit ||
    !oauthGithubButton ||
    !oauthGoogleButton ||
    !oauthDiscordButton ||
    !oauthInstagramButton
  )
    return;

  const pb = getPocketBase();
  const providers = [
    oauthGithubButton,
    oauthGoogleButton,
    oauthDiscordButton,
    oauthInstagramButton,
  ];

  const setBusyState = (busy: boolean) => {
    passwordEmailInput.disabled = busy;
    passwordInput.disabled = busy;
    passwordLoginSubmit.disabled = busy;
    providers.forEach((button) => {
      button.disabled = busy;
    });
  };
  const redirect = new URLSearchParams(window.location.search).get("redirect");

  const redirectIfNeeded = () => {
    if (!redirect) return;
    if (!redirect.startsWith("/")) return;
    window.location.href = redirect;
  };

  const updateStatus = () => {
    if (pb.authStore.isValid && pb.authStore.record?.email) {
      const email = String(pb.authStore.record.email);
      localStorage.setItem(AUTH_EMAIL_KEY, email);
      status.textContent = `Signed in as ${email}`;
      redirectIfNeeded();
      return;
    }
    localStorage.removeItem(AUTH_EMAIL_KEY);
    status.textContent = "Not signed in. Choose an OAuth provider to continue.";
  };

  const authenticateWithProvider = async (
    provider: "github" | "google" | "discord" | "instagram",
  ) => {
    status.textContent = "Opening OAuth login...";
    setBusyState(true);
    try {
      await pb.collection("users").authWithOAuth2({ provider });
      updateStatus();
    } catch (error) {
      status.textContent = `OAuth failed: ${(error as Error).message}`;
    } finally {
      setBusyState(false);
    }
  };

  passwordLoginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = passwordEmailInput.value.trim();
    const password = passwordInput.value;

    if (!email || !password) {
      status.textContent = "Please enter email and password.";
      return;
    }

    status.textContent = "Logging in...";
    setBusyState(true);

    try {
      await pb.collection("users").authWithPassword(email, password);
      passwordLoginForm.reset();
      updateStatus();
    } catch (error) {
      status.textContent = `Login failed: ${(error as Error).message}`;
    } finally {
      setBusyState(false);
    }
  });

  oauthGithubButton.addEventListener("click", () => {
    void authenticateWithProvider("github");
  });

  oauthGoogleButton.addEventListener("click", () => {
    void authenticateWithProvider("google");
  });

  oauthDiscordButton.addEventListener("click", () => {
    void authenticateWithProvider("discord");
  });

  oauthInstagramButton.addEventListener("click", () => {
    void authenticateWithProvider("instagram");
  });

  pb.authStore.onChange(() => {
    updateStatus();
  });

  updateStatus();
}
