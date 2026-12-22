export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
}

let toastTimer = 0;
let activeToast: HTMLDivElement | null = null;

function topLayerHost(): HTMLElement {
  return document.querySelector<HTMLDialogElement>("dialog[open]") ?? document.body;
}

export function showToast(message: string, tone: "info" | "error" = "info") {
  window.clearTimeout(toastTimer);
  activeToast?.remove();

  const toast = document.createElement("div");
  toast.className = "lifecount-toast";
  toast.dataset.tone = tone;
  toast.setAttribute("role", tone === "error" ? "alert" : "status");
  toast.setAttribute("aria-live", tone === "error" ? "assertive" : "polite");
  toast.textContent = message;

  topLayerHost().append(toast);
  activeToast = toast;

  toastTimer = window.setTimeout(() => {
    toast.classList.add("is-leaving");
    window.setTimeout(() => {
      if (activeToast === toast) activeToast = null;
      toast.remove();
    }, 180);
  }, 3000);
}

export function showConfirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const backdrop = document.createElement("div");
    backdrop.className = "lifecount-confirm-backdrop";

    const card = document.createElement("div");
    card.className = "lifecount-confirm-card";
    card.setAttribute("role", "alertdialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "lifecount-confirm-title");
    card.setAttribute("aria-describedby", "lifecount-confirm-desc");

    const title = document.createElement("h3");
    title.id = "lifecount-confirm-title";
    title.textContent = options.title;

    const desc = document.createElement("p");
    desc.id = "lifecount-confirm-desc";
    desc.textContent = options.message;

    const actions = document.createElement("div");
    actions.className = "lifecount-confirm-actions";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "lifecount-popover-button lifecount-popover-button-secondary";
    cancelBtn.textContent = options.cancelLabel;

    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.className = "lifecount-popover-button lifecount-popover-button-primary";
    confirmBtn.textContent = options.confirmLabel;

    let settled = false;
    const finish = (result: boolean) => {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onKeyDown, true);
      backdrop.remove();
      previousFocus?.focus({ preventScroll: true });
      resolve(result);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finish(false);
      }
    };

    cancelBtn.addEventListener("click", () => finish(false));
    confirmBtn.addEventListener("click", () => finish(true));
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) finish(false);
    });
    document.addEventListener("keydown", onKeyDown, true);

    actions.append(cancelBtn, confirmBtn);
    card.append(title, desc, actions);
    backdrop.append(card);
    topLayerHost().append(backdrop);
    confirmBtn.focus({ preventScroll: true });
  });
}
