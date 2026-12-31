// @vitest-environment jsdom
// Mounted studio theme behaviour. Every test lives under "app theme" so the
// focused runner can select them with -t "app theme".
import { describe, expect, it, vi } from "vitest";
import { mount, clickId, mountApp, unmountApp, openProjectWorkflow, IDBFactory, webcrypto,
  createMeasurementCaptureSession, getCaptureFieldDefinitions, addCaptureReadingForField, materializeCustomSizeDesign,
  gradePlanContext, gradePlan, GARMENTS } from "./app.test-support";
import { createThemeController, THEME_STORAGE_KEY } from "./theme-controller";
import { UI_CANVAS_DARK, UI_CANVAS_LIGHT } from "./ui-theme";

/** An OS colour-scheme preference the test can change. */
function stubOsTheme(dark: boolean) {
  const listeners = new Set<() => void>();
  const media = {
    matches: dark,
    addEventListener: (_type: string, listener: () => void) => { listeners.add(listener); },
    removeEventListener: (_type: string, listener: () => void) => { listeners.delete(listener); },
  };
  vi.stubGlobal("matchMedia", () => media);
  return {
    listeners,
    set(next: boolean) { media.matches = next; for (const listener of listeners) listener(); },
  };
}

function freshStorage(): void {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
}

const drawings = (root: HTMLElement): SVGElement[] =>
  [...root.querySelectorAll<SVGElement>("#canvas-host #inspection-content svg")]
    .filter((svg) => svg.closest("[hidden]") === null);

/** Hex and rgb() spellings of one colour compare equal. */
function colour(value: string): string {
  const probe = document.createElement("div");
  probe.style.color = value;
  return probe.style.color;
}

/** The colour each drawing is painted for. On the Tee's drafting surface (S1347 DZ-08) the SVG is
 * clear so the one CSS grid shows through it; its pattern ink must then be one theme's ink. */
const backgrounds = (root: HTMLElement): string[] =>
  [...new Set(drawings(root).map((svg) => {
    const own = colour(/background:s*([^;]+)/.exec(svg.getAttribute("style")!)![1]!);
    if (!svg.closest("#canvas-inspection[data-drafting-surface]")) return own;
    expect(own).toBe("transparent");
    const strokes = new Set([...svg.querySelectorAll("[stroke]")].map((node) => node.getAttribute("stroke")));
    const inked = [UI_CANVAS_LIGHT, UI_CANVAS_DARK].filter((palette) => strokes.has(palette.line));
    expect(inked).toHaveLength(1);
    return colour(inked[0]!.background);
  }))];

const thumbnails = (root: HTMLElement): string[] =>
  [...root.querySelectorAll<HTMLImageElement>("#garment-toggle-host .catalog-preview img")]
    .map((image) => decodeURIComponent(image.getAttribute("src")!));

const option = (root: HTMLElement, name: string): HTMLButtonElement =>
  root.querySelector<HTMLButtonElement>(`[data-theme-option="${name}"]`)!;

describe("app theme", () => {
  it("boots in the OS theme, redraws drawings and thumbnails on every switch, and keeps selection", () => {
    freshStorage();
    const os = stubOsTheme(true);
    const root = mount();
    document.body.append(root);

    expect(document.documentElement.dataset).toMatchObject({ theme: "dark", themePreference: "system" });
    expect(root.querySelector("#workspace-actions > #workspace-settings > summary")!.textContent).toBe("Settings");
    expect(option(root, "system").getAttribute("aria-pressed")).toBe("true");
    // The studio opens on the Tee's Garment step, which is on the drafting surface.
    expect(root.querySelector("#canvas-inspection")!.hasAttribute("data-drafting-surface")).toBe(true);
    expect(backgrounds(root)).toEqual([colour(UI_CANVAS_DARK.background)]);
    expect(thumbnails(root).length).toBeGreaterThan(10);
    for (const svg of thumbnails(root)) expect(svg).toContain(`background:${UI_CANVAS_DARK.background}`);

    clickId(root, "garment-fitted");
    const card = root.querySelector<HTMLButtonElement>("#garment-fitted")!;
    const search = root.querySelector<HTMLInputElement>("#starter-catalog-search")!;
    search.value = "tank";
    search.dispatchEvent(new Event("input", { bubbles: true }));

    os.set(false);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(root.querySelector("#theme-status")!.textContent).toBe("Following OS: Light");
    expect(backgrounds(root)).toEqual([colour(UI_CANVAS_LIGHT.background)]);
    for (const svg of thumbnails(root)) expect(svg).toContain(`background:${UI_CANVAS_LIGHT.background}`);
    // The same nodes, selection and search survive the refresh.
    expect(root.querySelector("#garment-fitted")).toBe(card);
    expect(card.getAttribute("aria-pressed")).toBe("true");
    expect(card.style.background).toBe("var(--ui-accent-tint)");
    expect(root.querySelector<HTMLInputElement>("#starter-catalog-search")!.value).toBe("tank");
    card.click();
    expect(card.getAttribute("aria-pressed")).toBe("true");

    option(root, "dark").click();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(option(root, "dark").getAttribute("aria-pressed")).toBe("true");
    expect(backgrounds(root)).toEqual([colour(UI_CANVAS_DARK.background)]);
    // An OS change does not move an override.
    os.set(true);
    os.set(false);
    expect(document.documentElement.dataset.theme).toBe("dark");

    // A preference change that resolves to the same theme redraws nothing.
    const drawing = drawings(root)[0];
    os.set(true);
    option(root, "system").click();
    expect(drawings(root)[0]).toBe(drawing);

    unmountApp();
    expect(os.listeners.size).toBe(0);
    root.remove();
  });

  it("keeps a persisted override across mounts and leaves a shared controller running", () => {
    freshStorage();
    localStorage.setItem(THEME_STORAGE_KEY, "light");
    const os = stubOsTheme(true);
    const controller = createThemeController();
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { themeController: controller });
    expect(option(root, "light").getAttribute("aria-pressed")).toBe("true");
    expect(backgrounds(root)).toEqual([colour(UI_CANVAS_LIGHT.background)]);

    unmountApp();
    // The page owns this controller: it keeps following the OS, and the old studio no longer reacts.
    expect(os.listeners.size).toBe(1);
    const before = root.innerHTML;
    controller.setPreference("dark");
    expect(root.innerHTML).toBe(before);
    expect(document.documentElement.dataset.theme).toBe("dark");

    mountApp(root, { themeController: controller });
    expect(option(root, "dark").getAttribute("aria-pressed")).toBe("true");
    expect(backgrounds(root)).toEqual([colour(UI_CANVAS_DARK.background)]);
    const settings = root.querySelector<HTMLDetailsElement>("#workspace-settings")!;
    settings.open = true;
    option(root, "dark").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(settings.open).toBe(false);
    expect(document.activeElement).toBe(root.querySelector("#workspace-settings-toggle"));
    unmountApp();
    controller.dispose();
    root.remove();
  });

  it("applies the theme to a reloaded studio that saved a starter design", () => {
    freshStorage();
    stubOsTheme(true);
    const first = mount();
    document.body.append(first);
    clickId(first, "starter-tee-classic-digital-v1");
    clickId(first, "save-pattern");
    unmountApp();
    first.remove();

    const root = mount();
    document.body.append(root);
    const starter = root.querySelector<HTMLButtonElement>("#starter-tee-classic-digital-v1")!;
    expect(starter.getAttribute("aria-pressed")).toBe("true");
    expect(backgrounds(root)).toEqual([colour(UI_CANVAS_DARK.background)]);
    option(root, "light").click();
    expect(root.querySelector("#starter-tee-classic-digital-v1")).toBe(starter);
    expect(starter.getAttribute("aria-pressed")).toBe("true");
    expect(backgrounds(root)).toEqual([colour(UI_CANVAS_LIGHT.background)]);
    unmountApp();
    root.remove();
  });

  it("draws every garment's screen views with the active theme's palette", () => {
    freshStorage();
    stubOsTheme(false);
    const controller = createThemeController();
    const root = mount({ themeController: controller });
    document.body.append(root);

    for (const [index, garment] of GARMENTS.entries()) {
      const theme = index % 2 === 0 ? "dark" : "light";
      controller.setPreference(theme);
      const expected = [colour(theme === "dark" ? UI_CANVAS_DARK.background : UI_CANVAS_LIGHT.background)];
      const check = (view: string, drawn = true): void => {
        if (drawn) expect(drawings(root).length, `${garment.name} ${view}`).toBeGreaterThan(0);
        if (drawings(root).length) expect(backgrounds(root), `${garment.name} ${view}`).toEqual(expected);
      };
      clickId(root, `garment-${garment.name}`);
      clickId(root, "view-pattern"); check("pattern");
      clickId(root, "view-body");
      for (const croquis of ["body-front-back", "body-front", "body-back", "body-side"]) {
        clickId(root, croquis);
        const button = root.querySelector<HTMLButtonElement>(`#${croquis}`)!;
        expect(button.style.color).toBe("var(--ui-on-accent)");
        check(croquis, !(garment.name === "jeans" && croquis === "body-side") && !(garment.name === "hoodie" && croquis === "body-side"));
      }
      clickId(root, "view-nest"); check("size run");
      expect(root.querySelector<HTMLButtonElement>("#view-nest")!.style.color).toBe("var(--ui-on-accent)");
      clickId(root, "view-fabric"); check("nesting");
      clickId(root, "nest-marker"); check("graded marker", false);
      expect(root.querySelector<HTMLButtonElement>("#nest-marker")!.getAttribute("aria-pressed") === "true"
        ? root.querySelector<HTMLButtonElement>("#nest-marker")!.style.color
        : "var(--ui-on-accent)").toBe("var(--ui-on-accent)");
      clickId(root, "nest-single");
      expect(root.querySelector<HTMLButtonElement>("#nest-single")!.style.color).toBe("var(--ui-on-accent)");
      clickId(root, "view-edit"); check("edit", false);
      clickId(root, "view-pattern");
      clickId(root, "assembled-preview-toggle"); check("assembled");
      clickId(root, "assembled-preview-toggle");
    }
    unmountApp();
    controller.dispose();
    root.remove();
  }, 600000);

  it("draws an approved custom one-size grade plan's size run in the active theme", async () => {
    freshStorage();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    stubOsTheme(true);
    const now = "2026-11-28T10:00:00.000Z";
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: "s1344-theme-custom", factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage, idFactory: () => webcrypto.randomUUID(), now: () => now,
    });
    let root: HTMLElement | null = null;
    try {
      let session = createMeasurementCaptureSession(webcrypto.randomUUID(), "tee", now, workflow.snapshot.activeStyle.id);
      for (const definition of getCaptureFieldDefinitions("tee")) {
        session = addCaptureReadingForField(session, definition.id, {
          id: webcrypto.randomUUID(), rawValue: String(definition.defaultValue), enteredUnit: definition.unit,
          provenance: "PRESET", evidenceStatus: "UNCONFIRMED", sourceLabel: "Synthetic digital preset",
          captureMethod: null, capturedAt: null, measurer: null,
        }, now);
      }
      await workflow.loadMeasurementCapture("tee");
      await workflow.saveMeasurementCapture(session, []);
      await workflow.createCustomSizeStyle("Theme run", materializeCustomSizeDesign(workflow.snapshot.activeStyle.design, session));
      const capture = await workflow.loadMeasurementCapture("tee");
      const context = await gradePlanContext.createGradePlanContext(workflow.snapshot.project.id,
        workflow.snapshot.activeStyle, capture!, webcrypto as unknown as Crypto);
      if (!context.ok) throw new Error(context.errors.join(" "));
      const targets = context.value.targets.map((target) => target.targetId);
      const created = gradePlan.createGradePlanDraft(context.value.binding, context.value.targets, now);
      if (!created.ok) throw new Error(created.errors.join(" "));
      await workflow.saveGradePlan(created.value);
      const drafted = gradePlan.updateGradePlanDraft(created.value, {
        basis: { kind: "user-authored-digital-rule", decision: "Authored digital rules", digitalRange: "M to L only" },
        declaredRange: "M and L; other sizes unresolved", baseSizeLabel: "M",
        sizes: [{ label: "M", position: 0 }, { label: "L", position: 1 }],
        targets: created.value.targets.map((target) => ({ ...target,
          deltas: [{ sizeLabel: "M", deltaFromBase: 0 }, { sizeLabel: "L", deltaFromBase: 0 }] })),
        exceptions: [],
      }, now);
      if (!drafted.ok) throw new Error(drafted.errors.join(" "));
      await workflow.saveGradePlan(drafted.value);
      const reviewed = gradePlan.reviewGradePlan(drafted.value, targets, context.value.binding, now);
      if (!reviewed.ok) throw new Error(reviewed.errors.join(" "));
      await workflow.saveGradePlan(reviewed.value);
      const approved = gradePlan.approveGradePlan(reviewed.value, targets, context.value.binding, now);
      if (!approved.ok) throw new Error(approved.errors.join(" "));
      await workflow.saveGradePlan(approved.value);

      root = mount({ projectWorkflow: workflow });
      document.body.append(root);
      clickId(root, "view-nest");
      await vi.waitFor(() => {
        expect(drawings(root!).length).toBeGreaterThan(0);
        expect(drawings(root!)[0]!.textContent).toContain("L");
      }, { timeout: 20000 });
      expect(backgrounds(root)).toEqual([colour(UI_CANVAS_DARK.background)]);
      option(root, "light").click();
      expect(backgrounds(root)).toEqual([colour(UI_CANVAS_LIGHT.background)]);
    } finally {
      unmountApp();
      workflow.close();
      root?.remove();
    }
  }, 60000);
});
