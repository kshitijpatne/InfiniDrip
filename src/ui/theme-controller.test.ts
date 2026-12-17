// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DARK_SCHEME_QUERY,
  THEME_STORAGE_KEY,
  applyDocumentTheme,
  createThemeController,
  mountThemeSettings,
  readStoredThemePreference,
  resolveTheme,
  themeSettingsMarkup,
  type ThemeController,
  type ThemeState,
  type ThemeWindow,
} from "./theme-controller";

interface FakeOptions {
  readonly stored?: string;
  readonly dark?: boolean;
  readonly readThrows?: boolean;
  readonly writeThrows?: boolean;
  readonly storageThrows?: boolean;
  readonly media?: "listenable" | "static" | "missing" | "throws";
}

/** A browser stand-in whose storage and OS preference the test controls. */
function fakeWindow(options: FakeOptions = {}) {
  const values = new Map<string, string>();
  if (options.stored !== undefined) values.set(THEME_STORAGE_KEY, options.stored);
  const listeners = new Set<() => void>();
  const flags = { readThrows: options.readThrows === true, writeThrows: options.writeThrows === true };
  const denied = (): never => { throw new DOMException("blocked", "SecurityError"); };
  const storage = {
    getItem: (key: string) => (flags.readThrows ? denied() : values.get(key) ?? null),
    setItem: (key: string, value: string) => { if (flags.writeThrows) denied(); values.set(key, value); },
  };
  const kind = options.media ?? "listenable";
  const media = {
    matches: options.dark === true,
    ...(kind === "listenable" ? {
      addEventListener: (_type: string, listener: () => void) => { listeners.add(listener); },
      removeEventListener: (_type: string, listener: () => void) => { listeners.delete(listener); },
    } : {}),
  };
  const document = window.document.implementation.createHTMLDocument("theme");
  const queries: string[] = [];
  const view = {
    document,
    get localStorage() { return options.storageThrows ? denied() : storage; },
    matchMedia: kind === "missing" ? undefined : (query: string) => {
      if (kind === "throws") throw new Error("no media queries");
      queries.push(query);
      return media;
    },
  } as unknown as ThemeWindow;
  return {
    view, values, flags, queries, listeners,
    root: document.documentElement,
    setOsDark(dark: boolean) { media.matches = dark; for (const listener of listeners) listener(); },
  };
}

const bootScript = (() => {
  const html = readFileSync("index.html", "utf8");
  return { html, code: /<script>([\s\S]*?)<\/script>/.exec(html)![1]! };
})();

function boot(view: ThemeWindow): void {
  new Function("window", "document", bootScript.code)(view, view.document);
}

const controllers: ThemeController[] = [];
function controllerFor(view?: ThemeWindow): ThemeController {
  const controller = view ? createThemeController(view) : createThemeController();
  controllers.push(controller);
  return controller;
}

afterEach(() => {
  for (const controller of controllers.splice(0)) controller.dispose();
  document.body.replaceChildren();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.themePreference;
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("theme resolution and storage", () => {
  it.each([
    ["system", true, "dark"], ["system", false, "light"],
    ["light", true, "light"], ["light", false, "light"],
    ["dark", true, "dark"], ["dark", false, "dark"],
  ] as const)("resolves %s with OS dark=%s to %s", (preference, prefersDark, theme) => {
    expect(resolveTheme(preference, prefersDark)).toBe(theme);
  });

  it.each([
    ["a stored override", { stored: "dark" }, "dark"],
    ["an empty store", {}, "system"],
    ["a corrupted value", { stored: "{\"theme\":\"dark\"}" }, "system"],
    ["an unknown value", { stored: "Dark" }, "system"],
    ["a throwing read", { stored: "dark", readThrows: true }, "system"],
    ["blocked storage access", { storageThrows: true }, "system"],
  ] as const)("reads %s", (_label, options, expected) => {
    expect(readStoredThemePreference(fakeWindow(options).view)).toBe(expected);
  });

  it("uses the page window and root element by default", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    expect(readStoredThemePreference()).toBe("dark");
    applyDocumentTheme({ preference: "dark", theme: "dark" });
    expect(document.documentElement.dataset).toMatchObject({ theme: "dark", themePreference: "dark" });
    // jsdom has no matchMedia, so System resolves to Light.
    localStorage.clear();
    expect(controllerFor().state()).toEqual({ preference: "system", theme: "light" });
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});

describe("theme controller", () => {
  it("follows the OS live while the preference is System, and stops when disposed", () => {
    const fake = fakeWindow({ dark: true });
    const controller = controllerFor(fake.view);
    const seen: ThemeState[] = [];
    const unsubscribe = controller.subscribeTheme((state) => seen.push(state));
    expect(fake.queries).toEqual([DARK_SCHEME_QUERY]);
    expect(controller.state()).toEqual({ preference: "system", theme: "dark" });
    expect(fake.root.dataset).toMatchObject({ theme: "dark", themePreference: "system" });

    fake.setOsDark(false);
    expect(fake.root.dataset.theme).toBe("light");
    fake.setOsDark(false);
    fake.setOsDark(true);
    expect(seen.map((state) => state.theme)).toEqual(["light", "dark"]);

    unsubscribe();
    fake.setOsDark(false);
    expect(seen).toHaveLength(2);
    expect(fake.listeners.size).toBe(1);
    controller.dispose();
    expect(fake.listeners.size).toBe(0);
    fake.setOsDark(true);
    expect(fake.root.dataset.theme).toBe("light");
  });

  it("keeps an override against OS changes and returns to following on System", () => {
    const fake = fakeWindow({ dark: false });
    const controller = controllerFor(fake.view);
    const listener = vi.fn();
    controller.subscribeTheme(listener);
    controller.setPreference("dark");
    expect(fake.values.get(THEME_STORAGE_KEY)).toBe("dark");
    expect(fake.root.dataset).toMatchObject({ theme: "dark", themePreference: "dark" });
    fake.setOsDark(true);
    fake.setOsDark(false);
    expect(fake.root.dataset.theme).toBe("dark");
    expect(listener).toHaveBeenCalledTimes(1);
    // The same choice again changes nothing.
    controller.setPreference("dark");
    expect(listener).toHaveBeenCalledTimes(1);

    controller.setPreference("system");
    expect(listener).toHaveBeenLastCalledWith({ preference: "system", theme: "light" });
    fake.setOsDark(true);
    expect(fake.root.dataset.theme).toBe("dark");
    expect(controllerFor(fake.view).state().preference).toBe("system");
  });

  it("restores a persisted override on the next load", () => {
    const fake = fakeWindow({ dark: true });
    controllerFor(fake.view).setPreference("light");
    expect(controllerFor(fake.view).state()).toEqual({ preference: "light", theme: "light" });
  });

  it.each(["static", "missing", "throws"] as const)("still switches themes when matchMedia is %s", (media) => {
    const fake = fakeWindow({ media });
    const controller = controllerFor(fake.view);
    expect(controller.state().theme).toBe("light");
    controller.setPreference("dark");
    expect(fake.root.dataset.theme).toBe("dark");
    expect(() => controller.dispose()).not.toThrow();
  });

  it("holds the choice in memory when storage refuses writes, until a write succeeds", () => {
    const fake = fakeWindow({ writeThrows: true, stored: "light" });
    controllerFor(fake.view).setPreference("dark");
    expect(fake.values.get(THEME_STORAGE_KEY)).toBe("light");
    expect(readStoredThemePreference(fake.view)).toBe("dark");
    expect(controllerFor(fake.view).state().theme).toBe("dark");

    fake.flags.writeThrows = false;
    controllerFor(fake.view).setPreference("system");
    expect(fake.values.get(THEME_STORAGE_KEY)).toBe("system");
    fake.values.set(THEME_STORAGE_KEY, "light");
    expect(readStoredThemePreference(fake.view)).toBe("light");
  });

  it("works with storage that cannot be reached at all", () => {
    const fake = fakeWindow({ storageThrows: true, dark: true });
    const controller = controllerFor(fake.view);
    expect(controller.state().theme).toBe("dark");
    controller.setPreference("light");
    expect(fake.root.dataset.theme).toBe("light");
    expect(readStoredThemePreference(fake.view)).toBe("light");
  });
});

describe("index.html boot script", () => {
  it("runs synchronously in head before the application module", () => {
    const head = /<head>([\s\S]*?)<\/head>/.exec(bootScript.html)![1]!;
    expect(head).toContain(bootScript.code);
    expect(bootScript.html.indexOf(bootScript.code)).toBeLessThan(bootScript.html.indexOf("/src/main.ts"));
  });

  const cases: FakeOptions[] = [undefined, "system", "light", "dark", "purple"].flatMap((stored) =>
    [true, false].map((dark) => ({ stored, dark })));
  cases.push(
    { readThrows: true, stored: "light", dark: true },
    { storageThrows: true, dark: true },
    { stored: "dark", media: "missing" },
    { stored: "system", media: "throws" },
  );

  it.each(cases)("applies the same theme as the controller for %o", (options) => {
    const booted = fakeWindow(options);
    const controlled = fakeWindow(options);
    boot(booted.view);
    controllerFor(controlled.view);
    expect(booted.root.dataset.theme).toBe(controlled.root.dataset.theme);
    expect(booted.root.dataset.themePreference).toBe(controlled.root.dataset.themePreference);
    expect(booted.root.dataset.theme).toMatch(/^(light|dark)$/);
  });
});

describe("theme settings control", () => {
  function render(options: FakeOptions = {}) {
    const fake = fakeWindow(options);
    const controller = controllerFor(fake.view);
    const host = document.createElement("div");
    host.innerHTML = `${themeSettingsMarkup()}<button id="elsewhere" type="button">Elsewhere</button>`;
    document.body.append(host);
    const cleanup = mountThemeSettings(host, controller);
    const details = host.querySelector<HTMLDetailsElement>("#workspace-settings")!;
    const summary = host.querySelector<HTMLElement>("#workspace-settings-toggle")!;
    const option = (name: string) => host.querySelector<HTMLButtonElement>(`[data-theme-option="${name}"]`)!;
    const pressed = () => [...host.querySelectorAll("[data-theme-option][aria-pressed='true']")]
      .map((button) => button.textContent);
    const status = () => host.querySelector("#theme-status")!.textContent;
    const key = (name: string, target: Element = option("dark")) => {
      const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event;
    };
    return { fake, controller, host, cleanup, details, summary, option, pressed, status, key };
  }

  it("renders a labelled group of three options in a closed Settings disclosure", () => {
    const host = document.createElement("div");
    host.innerHTML = themeSettingsMarkup({ preference: "dark", theme: "dark" });
    expect(host.querySelector("details")!.open).toBe(false);
    expect(host.querySelector("summary")!.textContent).toBe("Settings");
    const group = host.querySelector("[role='group']")!;
    expect(host.querySelector(`#${group.getAttribute("aria-labelledby")}`)!.textContent).toBe("Appearance theme");
    expect([...group.querySelectorAll("button")].map((button) =>
      [button.type, button.textContent, button.getAttribute("aria-pressed")]))
      .toEqual([["button", "System", "false"], ["button", "Light", "false"], ["button", "Dark", "true"]]);
    expect(host.querySelector("[role='status']")!.textContent).toBe("Dark");
  });

  it("syncs with the controller on mount and on every change, including OS changes", () => {
    const view = render({ dark: true });
    expect(view.pressed()).toEqual(["System"]);
    expect(view.status()).toBe("Following OS: Dark");
    view.fake.setOsDark(false);
    expect(view.status()).toBe("Following OS: Light");

    view.option("dark").click();
    expect(view.pressed()).toEqual(["Dark"]);
    expect(view.status()).toBe("Dark");
    expect(view.fake.values.get(THEME_STORAGE_KEY)).toBe("dark");
    expect(view.fake.root.dataset.theme).toBe("dark");
    view.option("light").click();
    expect(view.status()).toBe("Light");
    // A press on the panel itself chooses nothing.
    view.host.querySelector<HTMLElement>("#theme-status")!.click();
    expect(view.controller.state().preference).toBe("light");
    view.cleanup();
  });

  it("closes on Escape and returns focus to the Settings toggle", () => {
    const view = render();
    expect(view.key("Escape").defaultPrevented).toBe(false);
    view.details.open = true;
    expect(view.key("Tab").defaultPrevented).toBe(false);
    expect(view.details.open).toBe(true);
    view.option("light").focus();
    const outer = vi.fn();
    view.host.addEventListener("keydown", outer);
    expect(view.key("Escape").defaultPrevented).toBe(true);
    expect(view.details.open).toBe(false);
    expect(document.activeElement).toBe(view.summary);
    expect(outer).not.toHaveBeenCalled();
    view.cleanup();
  });

  it("closes on a press outside and stays open for presses inside", () => {
    const view = render();
    const outside = view.host.querySelector<HTMLButtonElement>("#elsewhere")!;
    outside.click();
    view.details.open = true;
    view.option("dark").click();
    expect(view.details.open).toBe(true);
    outside.click();
    expect(view.details.open).toBe(false);
    view.cleanup();
  });

  it("removes its document, element and controller listeners on cleanup", () => {
    const added = vi.spyOn(document, "addEventListener");
    const removed = vi.spyOn(document, "removeEventListener");
    const view = render();
    view.cleanup();
    expect(added.mock.calls.map(([type]) => type)).toEqual(["click"]);
    expect(removed.mock.calls[0]).toEqual(added.mock.calls[0]!.slice(0, 3));

    view.details.open = true;
    view.host.querySelector<HTMLButtonElement>("#elsewhere")!.click();
    view.key("Escape");
    expect(view.details.open).toBe(true);
    view.option("dark").click();
    expect(view.controller.state().preference).toBe("system");
    view.controller.setPreference("light");
    expect(view.pressed()).toEqual(["System"]);
  });
});
