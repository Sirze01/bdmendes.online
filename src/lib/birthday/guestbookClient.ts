import { listApprovedMessages, submitMessage } from "./store";

export async function mountGuestbook(root: Element | null): Promise<void> {
  if (!(root instanceof HTMLElement)) return;

  const list = root.querySelector<HTMLElement>("[data-role='message-list']");
  const form = root.querySelector<HTMLFormElement>("[data-role='guestbook-form']");
  const feedback = root.querySelector<HTMLElement>("[data-role='feedback']");
  const initialMessages = root.dataset.initialMessages;

  if (!list || !form || !feedback) return;

  const renderMessages = (messages: Awaited<ReturnType<typeof listApprovedMessages>>) => {
    if (messages.length === 0) {
      list.innerHTML = "<p class='text-sm text-base-content/70'>No approved messages yet.</p>";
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
        renderMessages(JSON.parse(initialMessages) as Awaited<ReturnType<typeof listApprovedMessages>>);
      }

      const messages = await listApprovedMessages();
      renderMessages(messages);
    } catch (error) {
      if (!initialMessages) {
        list.innerHTML = "<p class='text-sm text-error'>Unable to load guestbook messages from PocketBase.</p>";
      }
      feedback.textContent = `Failed to load messages: ${(error as Error).message}`;
    }
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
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

  await renderList();
}
