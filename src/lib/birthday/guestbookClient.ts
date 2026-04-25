import { listApprovedMessages, submitMessage } from "./store";
import PocketBase from "pocketbase";
import { getAuthLabel, isAuthenticated } from "./authState";

function getPocketBase(): PocketBase {
  const url =
    import.meta.env.PUBLIC_POCKETBASE_URL ||
    (typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:8090");
  return new PocketBase(url);
}

export async function mountGuestbook(root: Element | null): Promise<void> {
  if (!(root instanceof HTMLElement)) return;

  const list = root.querySelector<HTMLElement>("[data-role='message-list']");
  const form = root.querySelector<HTMLFormElement>(
    "[data-role='guestbook-form']",
  );
  const feedback = root.querySelector<HTMLElement>("[data-role='feedback']");
  const oauthGithubButton = root.querySelector<HTMLButtonElement>(
    "[data-role='oauth-github']",
  );
  const oauthGoogleButton = root.querySelector<HTMLButtonElement>(
    "[data-role='oauth-google']",
  );
  const oauthDiscordButton = root.querySelector<HTMLButtonElement>(
    "[data-role='oauth-discord']",
  );
  const submitButton = root.querySelector<HTMLButtonElement>(
    "[data-role='submit-message']",
  );
  const composerAuthHint = root.querySelector<HTMLElement>(
    "[data-role='composer-auth-hint']",
  );
  const oauthPanel = root.querySelector<HTMLElement>(
    "[data-role='oauth-panel']",
  );
  const composerSide = root.querySelector<HTMLElement>(
    "[data-role='composer-side']",
  );
  const authorNameInput = form?.querySelector<HTMLInputElement>(
    "[name='authorName']",
  );
  const initialMessages = root.dataset.initialMessages;

  if (
    !list ||
    !form ||
    !feedback ||
    !oauthGithubButton ||
    !oauthGoogleButton ||
    !oauthDiscordButton ||
    !oauthPanel ||
    !composerSide ||
    !submitButton ||
    !composerAuthHint ||
    !authorNameInput
  ) {
    return;
  }

  const pb = getPocketBase();

  const providers = [oauthGithubButton, oauthGoogleButton, oauthDiscordButton];

  const fillAuthorNameFromAuth = () => {
    if (!isAuthenticated(pb)) return;
    if (authorNameInput.value.trim().length > 0) return;

    const record =
      ((
        pb.authStore as unknown as {
          model?: Record<string, unknown>;
          record?: Record<string, unknown>;
        }
      ).model ??
        (
          pb.authStore as unknown as {
            model?: Record<string, unknown>;
            record?: Record<string, unknown>;
          }
        ).record) ||
      {};
    const displayName =
      (typeof record.displayName === "string" && record.displayName.trim()) ||
      (typeof record.name === "string" && record.name.trim()) ||
      (typeof record.username === "string" && record.username.trim()) ||
      (typeof record.email === "string" && record.email.trim()) ||
      "";

    if (displayName) {
      authorNameInput.value = displayName;
    }
  };

  const authenticateWithProvider = async (
    provider: "github" | "google" | "discord",
  ) => {
    feedback.textContent = "Opening OAuth login...";
    providers.forEach((button) => {
      button.disabled = true;
    });

    try {
      await pb.collection("users").authWithOAuth2({ provider });
      updateComposerState();
      fillAuthorNameFromAuth();
      feedback.textContent =
        "Login successful. You can now submit your message.";
    } catch (error) {
      feedback.textContent = `OAuth login failed: ${(error as Error).message}`;
    } finally {
      providers.forEach((button) => {
        button.disabled = false;
      });
    }
  };

  const updateComposerState = () => {
    const isLoggedIn = isAuthenticated(pb);
    const authLabel = getAuthLabel(pb);
    submitButton.disabled = !isLoggedIn;
    submitButton.textContent = isLoggedIn ? "Submit message" : "Login required";
    oauthPanel.classList.toggle("hidden", isLoggedIn);
    composerSide.classList.toggle("md:justify-center", isLoggedIn);
    composerSide.classList.toggle("md:justify-start", !isLoggedIn);

    providers.forEach((button) => {
      button.classList.toggle("btn-outline", !isLoggedIn);
      button.classList.toggle("btn-ghost", isLoggedIn);
      button.title = isLoggedIn ? "Authenticated" : button.title;
    });

    if (!isLoggedIn) {
      composerAuthHint.textContent = "Please login to submit a message.";
    } else {
      composerAuthHint.textContent = authLabel
        ? `Signed in as ${authLabel}.`
        : "";
    }
  };

  const renderMessages = (
    messages: Awaited<ReturnType<typeof listApprovedMessages>>,
  ) => {
    if (messages.length === 0) {
      list.innerHTML =
        "<p class='text-sm text-base-content/70'>No approved messages yet.</p>";
      return;
    }

    list.innerHTML = messages
      .map(
        (message) => `
          <article class='card bg-base-200 border border-base-300'>
            <div class='card-body p-4 gap-2'>
              <div class='flex justify-between gap-2 items-center'>
                <h3 class='font-semibold'>${message.authorName}</h3>
                <div class='text-xs text-base-content/60'>${new Date(message.createdAt).toLocaleString()}</div>
              </div>
              <p class='text-sm leading-relaxed'>${message.text}</p>
            </div>
          </article>
        `,
      )
      .join("");
  };

  const renderList = async () => {
    try {
      if (initialMessages) {
        renderMessages(
          JSON.parse(initialMessages) as Awaited<
            ReturnType<typeof listApprovedMessages>
          >,
        );
      }

      const messages = await listApprovedMessages();
      renderMessages(messages);
    } catch (error) {
      if (!initialMessages) {
        list.innerHTML =
          "<p class='text-sm text-error'>Unable to load guestbook messages from PocketBase.</p>";
      }
      feedback.textContent = `Failed to load messages: ${(error as Error).message}`;
    }
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!pb.authStore.isValid) {
      composerAuthHint.textContent = "Please login to submit a message.";
      return;
    }

    const formData = new FormData(form);
    const authorName = String(formData.get("authorName") ?? "").trim();
    const text = String(formData.get("text") ?? "").trim();

    if (!authorName || !text) {
      feedback.textContent = "Please provide your name and a message.";
      return;
    }

    if (text.length > 500) {
      feedback.textContent = "Please keep your message under 500 characters.";
      return;
    }

    try {
      await submitMessage({ authorName, text }, "pending");
      feedback.textContent = "Message submitted. It will appear once approved.";
      form.reset();
      await renderList();
    } catch (error) {
      feedback.textContent = `Could not submit message: ${(error as Error).message}`;
    }
  });

  oauthGithubButton.addEventListener("click", () => {
    if (pb.authStore.isValid) return;
    void authenticateWithProvider("github");
  });

  oauthGoogleButton.addEventListener("click", () => {
    if (pb.authStore.isValid) return;
    void authenticateWithProvider("google");
  });

  oauthDiscordButton.addEventListener("click", () => {
    if (isAuthenticated(pb)) return;
    void authenticateWithProvider("discord");
  });

  pb.authStore.onChange(() => {
    updateComposerState();
    fillAuthorNameFromAuth();
  });

  updateComposerState();
  fillAuthorNameFromAuth();

  await renderList();
}
