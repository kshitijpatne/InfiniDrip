import "./startup-recovery.css";
import { ProjectRepositoryError } from "./project-repository";

export type StartupAttempt = { readonly failed: false } | { readonly failed: true; readonly error: unknown };

export interface StartupSteps<T> {
  readonly open: () => Promise<T>;
  readonly mount: (opened: T) => void;
  /** Releases what `open` acquired when mounting fails, so Retry does not hold a second connection. */
  readonly release: (opened: T) => void;
}

const DEFAULT_EXPLANATION =
  "InfiniDrip couldn't finish opening the projects stored on this device. " +
  "Retry repeats the normal opening steps and doesn't clear anything stored here.";

// Only repository codes whose cause is known at their throw sites get specific advice.
const CODE_EXPLANATIONS: Partial<Record<ProjectRepositoryError["code"], string>> = {
  blocked: "Another InfiniDrip tab or window is keeping project storage busy. " +
    "Close the other InfiniDrip tabs or windows, then retry.",
  "unsupported-version": "Project storage on this device uses a version this copy of InfiniDrip can't read. " +
    "Open the latest InfiniDrip, then retry.",
  "quota-exceeded": "This device is out of space for project storage. Free some space, then retry.",
};

export function startupFailureExplanation(error: unknown): string {
  return (error instanceof ProjectRepositoryError ? CODE_EXPLANATIONS[error.code] : undefined) ?? DEFAULT_EXPLANATION;
}

export function startupFailureDetail(error: unknown): string {
  if (error instanceof ProjectRepositoryError) return `${error.name} (${error.code})\n${error.message}`;
  if (error instanceof Error) return `${error.name}\n${error.message}`;
  if (typeof error === "string") return error;
  return `Non-error value (${typeof error})`;
}

async function attemptStart<T>(root: HTMLElement, steps: StartupSteps<T>): Promise<StartupAttempt> {
  let opened: T;
  try {
    opened = await steps.open();
  } catch (error) {
    return { failed: true, error };
  }
  try {
    root.replaceChildren();
    steps.mount(opened);
    return { failed: false };
  } catch (error) {
    steps.release(opened);
    return { failed: true, error };
  }
}

export async function startWithRecovery<T>(root: HTMLElement, steps: StartupSteps<T>): Promise<void> {
  root.replaceChildren();
  const result = await attemptStart(root, steps);
  if (result.failed) renderStartupRecovery(root, result.error, () => attemptStart(root, steps));
}

/** Renders the startup failure screen; `retry` must resolve (never reject) with the next attempt's outcome. */
export function renderStartupRecovery(root: HTMLElement, error: unknown, retry: () => Promise<StartupAttempt>): void {
  const main = document.createElement("main");
  main.className = "startup-recovery";
  main.setAttribute("aria-labelledby", "startup-recovery-title");
  const eyebrow = document.createElement("p");
  eyebrow.className = "startup-recovery-eyebrow";
  eyebrow.textContent = "Project storage";
  const heading = document.createElement("h1");
  heading.id = "startup-recovery-title";
  heading.tabIndex = -1;
  heading.textContent = "Can't open local projects";
  const explanation = document.createElement("p");
  explanation.className = "startup-recovery-lead";
  const actions = document.createElement("div");
  actions.className = "startup-recovery-actions";
  const retryButton = document.createElement("button");
  retryButton.type = "button";
  retryButton.className = "startup-recovery-retry";
  retryButton.textContent = "Retry";
  retryButton.setAttribute("aria-describedby", "startup-recovery-status");
  const status = document.createElement("p");
  status.id = "startup-recovery-status";
  status.className = "startup-recovery-status";
  status.setAttribute("role", "status");
  actions.append(retryButton, status);
  const details = document.createElement("details");
  details.className = "startup-recovery-details";
  const summary = document.createElement("summary");
  summary.textContent = "Technical details";
  const detail = document.createElement("pre");
  details.append(summary, detail);
  main.append(eyebrow, heading, explanation, actions, details);

  const showFailure = (failure: unknown): void => {
    explanation.textContent = startupFailureExplanation(failure);
    detail.textContent = startupFailureDetail(failure);
  };
  showFailure(error);
  root.replaceChildren(main);
  heading.focus();

  let busy = false;
  retryButton.addEventListener("click", () => {
    if (busy) return;
    busy = true;
    // aria-disabled rather than disabled keeps keyboard focus on Retry while it runs.
    retryButton.setAttribute("aria-disabled", "true");
    main.setAttribute("aria-busy", "true");
    status.classList.remove("startup-recovery-status-failed");
    status.textContent = "Opening local projects…";
    void retry().then((result) => {
      if (!result.failed) return;
      busy = false;
      retryButton.removeAttribute("aria-disabled");
      main.removeAttribute("aria-busy");
      showFailure(result.error);
      status.classList.add("startup-recovery-status-failed");
      status.textContent = "Retry didn't open local projects.";
      // A failed mount clears the root, so restore this screen before returning focus.
      if (!main.isConnected) root.replaceChildren(main);
      retryButton.focus();
    });
  });
}
