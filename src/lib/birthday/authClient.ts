import PocketBase from "pocketbase";

const AUTH_EMAIL_KEY = "birthday.auth.userEmail";

function getPocketBase(): PocketBase {
  const url = import.meta.env.PUBLIC_POCKETBASE_URL || "http://127.0.0.1:8090";
  return new PocketBase(url);
}

export function mountAuthPanel(root: Element | null): void {
  if (!root) return;

  const status = root.querySelector<HTMLElement>("[data-role='auth-status']");
  const registerForm = root.querySelector<HTMLFormElement>("[data-role='register-form']");
  const loginForm = root.querySelector<HTMLFormElement>("[data-role='login-form']");
  const oauthButton = root.querySelector<HTMLButtonElement>("[data-role='oauth-google']");
  const logoutButton = root.querySelector<HTMLButtonElement>("[data-role='logout']");

  if (!status || !registerForm || !loginForm || !oauthButton || !logoutButton) return;

  const pb = getPocketBase();

  const updateStatus = () => {
    if (pb.authStore.isValid && pb.authStore.record?.email) {
      const email = String(pb.authStore.record.email);
      localStorage.setItem(AUTH_EMAIL_KEY, email);
      status.textContent = `Signed in as ${email}`;
      return;
    }
    localStorage.removeItem(AUTH_EMAIL_KEY);
    status.textContent = "Not signed in.";
  };

  registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(registerForm);
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "").trim();

    try {
      await pb.collection("users").create({
        email,
        password,
        passwordConfirm: password,
      });
      await pb.collection("users").requestVerification(email);
      status.textContent = "Registration complete. Check email for verification link.";
      registerForm.reset();
    } catch (error) {
      status.textContent = `Registration failed: ${(error as Error).message}`;
    }
  });

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(loginForm);
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "").trim();

    try {
      await pb.collection("users").authWithPassword(email, password);
      status.textContent = "Login successful.";
      loginForm.reset();
      updateStatus();
    } catch (error) {
      status.textContent = `Login failed: ${(error as Error).message}`;
    }
  });

  oauthButton.addEventListener("click", async () => {
    try {
      await pb.collection("users").authWithOAuth2({ provider: "google" });
      updateStatus();
    } catch (error) {
      status.textContent = `OAuth failed: ${(error as Error).message}`;
    }
  });

  logoutButton.addEventListener("click", () => {
    pb.authStore.clear();
    localStorage.removeItem(AUTH_EMAIL_KEY);
    updateStatus();
  });

  updateStatus();
}
