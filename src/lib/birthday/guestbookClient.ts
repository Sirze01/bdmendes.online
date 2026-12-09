import { submitMessage } from "./store";
import { getAuthEmail, getAuthLabel, isAuthenticated } from "./authState";
import { mountOAuthButtons } from "./authClient";
import type { GuestbookMessage } from "./types";
import { escapeHtml, getPocketBase } from "./util";

/** Approved messages, plus the signed-in visitor's own pending ones. */
async function listVisibleMessages(): Promise<GuestbookMessage[]> {
  const pb = getPocketBase();
  const email = isAuthenticated(pb) ? getAuthEmail(pb) : null;
  return pb.collection("guestbook_messages").getFullList<GuestbookMessage>({
    filter: email
      ? pb.filter("status = 'approved' || (status = 'pending' && authorEmail = {:email})", {
          email,
        })
      : "status = 'approved'",
    sort: "-createdAt",
  });
}

function renderMessage(message: GuestbookMessage): string {
  const date = new Date(message.createdAt).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const pending =
    message.status === "pending"
      ? "<span class='badge badge-warning badge-outline'>Waiting for approval · only you can see it</span>"
      : "";
  return `
    <article class='flex flex-col'>
      <div class='entry-row px-4 py-4 space-y-1'>
        <div class='flex flex-wrap items-baseline justify-between gap-2'>
          <h3 class='text-xl font-bold'>${escapeHtml(message.authorName)}</h3>
          <span class='badge badge-dash'>${escapeHtml(date)}</span>
        </div>
        <p class='leading-relaxed whitespace-pre-line'>${escapeHtml(message.text)}</p>
        ${pending ? `<div class='flex justify-end pt-1'>${pending}</div>` : ""}
      </div>
      <div class='divider my-0'></div>
    </article>`;
}

export async function mountGuestbook(root: Element | null): Promise<void> {
  if (!(root instanceof HTMLElement)) return;

  const list = root.querySelector<HTMLElement>("[data-role='message-list']");
  const form = root.querySelector<HTMLFormElement>("[data-role='guestbook-form']");
  const signedOut = root.querySelector<HTMLElement>("[data-role='signed-out']");
  const feedback = root.querySelector<HTMLElement>("[data-role='feedback']");
  const signedInAs = root.querySelector<HTMLElement>("[data-role='signed-in-as']");
  const counter = root.querySelector<HTMLElement>("[data-role='counter']");
  const submitButton = root.querySelector<HTMLButtonElement>("[data-role='submit-message']");
  const nameInput = form?.querySelector<HTMLInputElement>("[name='authorName']");
  const textInput = form?.querySelector<HTMLTextAreaElement>("[name='text']");
  if (
    !list ||
    !form ||
    !signedOut ||
    !feedback ||
    !signedInAs ||
    !counter ||
    !submitButton ||
    !nameInput ||
    !textInput
  ) {
    return;
  }

  const pb = getPocketBase();

  const renderList = async () => {
    try {
      const messages = await listVisibleMessages();
      list.innerHTML = messages.length
        ? messages.map(renderMessage).join("")
        : "<p class='text-base-content/70 px-4'>No messages yet. Be the first!</p>";
    } catch (error) {
      list.innerHTML = `<p class='text-error px-4'>Could not load messages: ${escapeHtml((error as Error).message)}</p>`;
    }
  };

  const syncAuth = () => {
    const loggedIn = isAuthenticated(pb);
    signedOut.classList.toggle("hidden", loggedIn);
    form.classList.toggle("hidden", !loggedIn);
    signedInAs.textContent = loggedIn ? `Signed in as ${getAuthLabel(pb)}` : "";
    if (loggedIn && !nameInput.value.trim()) {
      // never prefill an email address: the name is shown publicly
      const record = (pb.authStore.record ?? {}) as Record<string, unknown>;
      const name =
        (typeof record.displayName === "string" && record.displayName.trim()) ||
        (typeof record.name === "string" && record.name.trim()) ||
        "";
      if (name && !name.includes("@")) nameInput.value = name;
    }
  };

  const updateCounter = () => {
    counter.textContent = `${textInput.value.length} / 500`;
  };
  textInput.addEventListener("input", updateCounter);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const authorName = nameInput.value.trim();
    const text = textInput.value.trim();
    if (!authorName || !text) {
      feedback.textContent = "Please write your name and a message.";
      return;
    }
    submitButton.disabled = true;
    try {
      await submitMessage({ authorName, text });
      textInput.value = "";
      updateCounter();
      feedback.textContent = "Thanks! Your message will appear once it's approved. 🎉";
      await renderList();
    } catch (error) {
      feedback.textContent = `Could not send your message: ${(error as Error).message}`;
    } finally {
      submitButton.disabled = false;
    }
  });

  mountOAuthButtons(signedOut, (message) => {
    feedback.textContent = message;
  });

  pb.authStore.onChange(() => {
    syncAuth();
    void renderList();
  });

  syncAuth();
  await renderList();
}
