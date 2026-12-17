// Screen theme: the System / Light / Dark preference, its persistence, live OS
// tracking and the Settings control that changes it. index.html applies the same
// resolution before first paint; theme-controller.test.ts holds the two together.

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "infinidrip_theme_v1";
export const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";

export interface ThemeState {
  readonly preference: ThemePreference;
  readonly theme: ResolvedTheme;
}

/** The browser surfaces the theme reads and writes. */
export type ThemeWindow = Pick<Window, "document" | "localStorage" | "matchMedia">;

export interface ThemeController {
  state(): ThemeState;
  setPreference(preference: ThemePreference): void;
  subscribeTheme(listener: (state: ThemeState) => void): () => void;
  dispose(): void;
}

const PREFERENCES: readonly ThemePreference[] = ["system", "light", "dark"];
const PREFERENCE_LABELS: Readonly<Record<ThemePreference, string>> = { system: "System", light: "Light", dark: "Dark" };

/** Keeps the choice for this page when storage is blocked or full. */
const unsaved = new WeakMap<ThemeWindow, ThemePreference>();

function isThemePreference(value: unknown): value is ThemePreference {
  return PREFERENCES.includes(value as ThemePreference);
}

export function resolveTheme(preference: ThemePreference, prefersDark: boolean): ResolvedTheme {
  if (preference !== "system") return preference;
  return prefersDark ? "dark" : "light";
}

export function readStoredThemePreference(view: ThemeWindow = window): ThemePreference {
  const held = unsaved.get(view);
  if (held) return held;
  try {
    const stored = view.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

function storeThemePreference(view: ThemeWindow, preference: ThemePreference): void {
  try {
    view.localStorage.setItem(THEME_STORAGE_KEY, preference);
    unsaved.delete(view);
  } catch {
    unsaved.set(view, preference);
  }
}

export function applyDocumentTheme(state: ThemeState, root: HTMLElement = document.documentElement): void {
  root.dataset.theme = state.theme;
  root.dataset.themePreference = state.preference;
}

export function createThemeController(view: ThemeWindow = window): ThemeController {
  let media: MediaQueryList | undefined;
  try {
    media = view.matchMedia?.(DARK_SCHEME_QUERY);
  } catch {
    media = undefined;
  }
  const listeners = new Set<(state: ThemeState) => void>();
  const stateFor = (preference: ThemePreference): ThemeState =>
    ({ preference, theme: resolveTheme(preference, media?.matches === true) });
  let current = stateFor(readStoredThemePreference(view));

  const publish = (next: ThemeState): void => {
    const changed = next.preference !== current.preference || next.theme !== current.theme;
    current = next;
    applyDocumentTheme(current, view.document.documentElement);
    if (changed) for (const listener of [...listeners]) listener(current);
  };
  const followSystem = (): void => publish(stateFor(current.preference));
  media?.addEventListener?.("change", followSystem);
  publish(current);

  return {
    state: () => current,
    setPreference(preference) {
      storeThemePreference(view, preference);
      publish(stateFor(preference));
    },
    subscribeTheme(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    dispose() {
      media?.removeEventListener?.("change", followSystem);
      listeners.clear();
    },
  };
}

function themeStatusText(state: ThemeState): string {
  const resolved = PREFERENCE_LABELS[state.theme];
  return state.preference === "system" ? `Following OS: ${resolved}` : resolved;
}

export function themeSettingsMarkup(state: ThemeState = { preference: "system", theme: "light" }): string {
  const options = PREFERENCES.map((preference) =>
    `<button type="button" data-theme-option="${preference}" aria-pressed="${preference === state.preference}">` +
    `${PREFERENCE_LABELS[preference]}</button>`).join("");
  return `<details id="workspace-settings" class="workspace-settings">` +
    `<summary id="workspace-settings-toggle">Settings</summary>` +
    `<div class="workspace-settings-panel">` +
    `<p id="theme-group-label" class="workspace-settings-label">Appearance theme</p>` +
    `<div class="theme-options" role="group" aria-labelledby="theme-group-label">${options}</div>` +
    `<p id="theme-status" class="theme-status" role="status" aria-live="polite">${themeStatusText(state)}</p>` +
    `</div></details>`;
}

/** Wire the Settings disclosure rendered by themeSettingsMarkup; returns its cleanup. */
export function mountThemeSettings(root: ParentNode, controller: ThemeController): () => void {
  const details = root.querySelector<HTMLDetailsElement>("#workspace-settings")!;
  const summary = details.querySelector<HTMLElement>("#workspace-settings-toggle")!;
  const status = details.querySelector<HTMLElement>("#theme-status")!;
  const buttons = [...details.querySelectorAll<HTMLButtonElement>("[data-theme-option]")];
  const owner = details.ownerDocument;

  const sync = (state: ThemeState): void => {
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.themeOption === state.preference));
    }
    status.textContent = themeStatusText(state);
  };
  const choose = (event: Event): void => {
    const button = (event.target as Element).closest<HTMLButtonElement>("[data-theme-option]");
    if (button) controller.setPreference(button.dataset.themeOption as ThemePreference);
  };
  const closeOnEscape = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || !details.open) return;
    event.preventDefault();
    event.stopPropagation();
    details.open = false;
    summary.focus();
  };
  const closeOnOutsidePress = (event: Event): void => {
    if (details.open && !details.contains(event.target as Node)) details.open = false;
  };

  details.addEventListener("click", choose);
  details.addEventListener("keydown", closeOnEscape);
  owner.addEventListener("click", closeOnOutsidePress, true);
  const unsubscribe = controller.subscribeTheme(sync);
  sync(controller.state());

  return () => {
    unsubscribe();
    details.removeEventListener("click", choose);
    details.removeEventListener("keydown", closeOnEscape);
    owner.removeEventListener("click", closeOnOutsidePress, true);
  };
}
