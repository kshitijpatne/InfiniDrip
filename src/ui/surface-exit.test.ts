// @vitest-environment jsdom
// EPIC-6 exit audit (Slice 129): one style's artwork end to end on every
// garment — panel, preview, print sheet, tech pack, save/load — through the
// real mounted app. Live-browser responsive/console proof stays Codex-side.
// The Tee places logos instead; app-tee-logo.test.ts carries it end to end.
import { describe, it, expect, vi } from "vitest";
import { mountApp } from "./app";

const GARMENTS = ["fitted", "tank", "polo", "woven-shirt", "skirt", "trouser", "shorts"];
/** A role every garment family actually drafts (the trouser splits fronts). */
const ROLE_FOR: Record<string, string> = { trouser: "frontLeft", shorts: "frontLeft" };

const clickId = (root: HTMLElement, id: string): void => {
  root.querySelector<HTMLElement>(`#${id}`)!.click();
};

describe("EPIC-6 exit audit", () => {
  it("carries one style's artwork end to end on every garment", async () => {
    const downloaded: string[] = [];
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn(function (this: HTMLAnchorElement) {
      downloaded.push(this.download);
    });
    for (const garment of GARMENTS) {
      localStorage.clear();
      downloaded.length = 0;
      const root = document.createElement("div");
      document.body.appendChild(root);
      try {
        mountApp(root);
        root.querySelector<HTMLElement>("#welcome-skip")?.click();
        root.querySelector<HTMLButtonElement>(`#garment-${garment}`)!.click();
        clickId(root, "journey-step-fit");
        const role = ROLE_FOR[garment] ?? "front";
        root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "exit-print";
        root.querySelector<HTMLInputElement>("#surface-new-role")!.value = role;
        // A mark that fits the real shape of every garment's piece (the 20 x 25 cm default does not fit a trouser leg).
        root.querySelector<HTMLInputElement>("#surface-new-width")!.value = "6";
        root.querySelector<HTMLInputElement>("#surface-new-height")!.value = "6";
        root.querySelector<HTMLButtonElement>("#surface-add")!.click();
        if (garment === "trouser") {
          // Quarter leg panels are narrow; fit the audit artwork inside them.
          for (const [field, value] of [["widthCm", "5"], ["heightCm", "5"]] as const) {
            const input = root.querySelector<HTMLInputElement>(
              `input[data-surface-index="0"][data-surface-field="${field}"]`)!;
            input.value = value;
            input.dispatchEvent(new Event("focusout", { bubbles: true }));
          }
        }
        expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(1);
        expect(root.querySelector('#surface-preview polygon[data-placement="exit-print"]')).not.toBeNull();
        expect(root.querySelector("#guidance-host")!.textContent).not.toContain("exit-print");
        clickId(root, "journey-next");
        clickId(root, "journey-next");
        const sheet = root.querySelector<HTMLButtonElement>("#export-surface-sheet")!;
        expect(sheet.disabled).toBe(false);
        sheet.click();
        const techPack = root.querySelector<HTMLButtonElement>("#export-techpack")!;
        expect(techPack.disabled, root.querySelector("#export-blocked-reason")?.textContent ?? garment).toBe(false);
        techPack.click();
        await vi.waitFor(() => expect(downloaded).toHaveLength(2), { timeout: 10_000 });
        expect(downloaded).toEqual([`${garment}-surface-sheet.svg`, `${garment}-techpack.pdf`]);
        clickId(root, "save-pattern");
        root.querySelector<HTMLButtonElement>("#export-svg")!.click();
        clickId(root, "load-pattern");
        clickId(root, "workspace-confirm-accept");
        expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(1);
        expect(root.querySelector('#surface-preview polygon[data-placement="exit-print"]')).not.toBeNull();
      } finally {
        root.remove();
      }
    }
  }, 295_000);
});
