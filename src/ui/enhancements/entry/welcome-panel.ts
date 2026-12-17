/** First-run entry framing. Static content only: the real welcome actions come from the tutorial markup the app appends. */
export const WELCOME_SCOPE_CLASS = "uiq-entry";

export interface WelcomePanelController {
  readonly root: HTMLElement;
  dispose(): void;
}

/** Mount one native, accessible entry region without changing host siblings. */
export function mountWelcomePanel(host: HTMLElement): WelcomePanelController {
  const doc = host.ownerDocument;
  const root = doc.createElement("section");
  root.className = `uiq-foundation ${WELCOME_SCOPE_CLASS}`;
  root.setAttribute("aria-label", "InfiniDrip welcome");

  const content = doc.createElement("div");
  content.className = "uiq-entry__content";

  const wordmark = doc.createElement("h1");
  wordmark.className = "uiq-entry__wordmark";
  wordmark.textContent = "InfiniDrip";

  const welcome = doc.createElement("p");
  welcome.className = "uiq-entry__welcome";
  welcome.textContent = "Draft a garment pattern from your own measurements.";

  const description = doc.createElement("p");
  description.className = "uiq-entry__description";
  description.textContent = "Choose a starting garment, enter measurements, then check and export pattern files. Saving keeps your work on this device.";

  content.append(wordmark, welcome, description);
  root.append(content);
  host.append(root);

  return {
    root,
    dispose: () => root.remove(),
  };
}
