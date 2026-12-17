// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import axe from "axe-core";
import { mountApp } from "./app";

const mount = (options: Parameters<typeof mountApp>[1] = {}): HTMLDivElement => {
  const root = document.createElement("div");
  mountApp(root, options);
  document.body.append(root);
  return root;
};

const click = (root: HTMLElement, id: string): void => {
  root.querySelector<HTMLElement>(`#${id}`)!.click();
};

const audit = async (label: string): Promise<void> => {
  // jsdom has no layout engine, so color contrast is reviewed in the live
  // browser matrix; axe still covers structural and ARIA rules here.
  const result = await axe.run(document.body, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(result.violations, label).toEqual([]);
};

describe("Slice 121 accessibility audit", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    localStorage.clear();
  });

  it("keeps the Welcome, Garment, and Measure stages free of axe violations", async () => {
    const root = mount({ uiqCanvasTourEnabled: false });
    await audit("welcome");
    click(root, "welcome-start");
    await audit("Garment");
    click(root, "journey-next");
    await audit("measure");
  // Three whole-app axe runs need more wall time when the full suite is busy.
  }, 60_000);

  it("covers Style, Check, Export, assembled, view-menu, and load-dialog states", async () => {
    const root = mount({ uiqCanvasTourEnabled: false });
    click(root, "welcome-start");
    click(root, "journey-step-fit");
    await audit("style");
    click(root, "assembled-preview-toggle");
    await audit("assembled");
    click(root, "assembled-preview-toggle");
    click(root, "journey-next");
    await audit("check");
    click(root, "journey-next");
    await audit("export");
    root.querySelector<HTMLDetailsElement>("#advanced-views")!.open = true;
    await audit("more views");
    click(root, "journey-step-measure");
    click(root, "save-pattern");
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "101";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    click(root, "load-pattern");
    await audit("load confirmation dialog");
  // Six whole-app axe runs span more UI states and can exceed one minute when
  // the complete coverage suite is running concurrently.
  }, 120_000);

  it("covers the chooser, Garment panel, template preview, switch guard and spotlight tour", async () => {
    const root = mount();
    await audit("chooser");
    click(root, "garment-tee");
    await audit("garment panel");
    root.querySelector<HTMLDetailsElement>("#help-menu")!.open = true;
    click(root, "tour-start");
    await audit("spotlight tour");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    const length = root.querySelector<HTMLInputElement>("#hem-length")!;
    length.value = "120";
    length.dispatchEvent(new Event("change", { bubbles: true }));
    await audit("refused length");
    length.value = "74";
    length.dispatchEvent(new Event("change", { bubbles: true }));
    click(root, "open-templates");
    root.querySelector<HTMLButtonElement>("[data-starter-entry]:not([data-other-recipe]) [data-starter-entry-id]")!.click();
    await audit("template preview");
    click(root, "template-apply");
    await audit("switch guard");
  }, 120_000);
});
