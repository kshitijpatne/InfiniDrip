// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { mount, clickId } from "./app.test-support";

describe("C2 flat capability routing", () => {
  it.each(["jeans", "hoodie"])("discloses %s availability before selection and restores a supported view", (recipe) => {
    localStorage.clear(); const root = mount();
    clickId(root, "journey-step-fit"); clickId(root, "journey-next"); clickId(root, "journey-next");
    clickId(root, "view-flat");
    expect(root.querySelector("#view-flat")!.getAttribute("aria-pressed")).toBe("true");
    clickId(root, `garment-${recipe}`);
    const flat = root.querySelector<HTMLButtonElement>("#view-flat")!;
    expect(flat.disabled).toBe(true); expect(flat.getAttribute("aria-pressed")).toBe("false");
    expect(root.querySelector("#view-pattern")!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector<HTMLElement>("#flat-view-availability")!.hidden).toBe(false);
    expect(root.querySelector("#flat-view-availability")!.textContent).toContain("Use Pattern or Body.");
    expect(root.querySelector("#canvas-host")!.textContent).not.toContain("UNSUPPORTED_RECIPE");
    clickId(root, "garment-tee");
    expect(flat.disabled).toBe(false); expect(flat.title).toBe("");
    expect(root.querySelector<HTMLElement>("#flat-view-availability")!.hidden).toBe(true);
    clickId(root, "view-body"); expect(root.querySelector("#view-body")!.getAttribute("aria-pressed")).toBe("true");
  });

  it("discloses flat availability for every garment from the mapping before Technical flat is chosen", () => {
    localStorage.clear(); const root = mount();
    clickId(root, "journey-step-fit"); clickId(root, "journey-next"); clickId(root, "journey-next");
    const flat = root.querySelector<HTMLButtonElement>("#view-flat")!;
    const note = root.querySelector<HTMLElement>("#flat-view-availability")!;
    const cards = [...root.querySelectorAll<HTMLButtonElement>("button.garment-card[id^='garment-']")].map((card) => card.id.slice("garment-".length));
    const supportedGarments = ["tee", "fitted", "tank", "polo", "woven-shirt", "skirt", "trouser", "shorts", "jogger", "crewneck"];
    expect(cards.sort()).toEqual([...supportedGarments, "jeans", "hoodie"].sort());
    for (const name of cards) {
      clickId(root, `garment-${name}`);
      const supported = supportedGarments.includes(name);
      expect(flat.disabled, name).toBe(!supported);
      expect(note.hidden, name).toBe(supported);
      if (supported) { expect(flat.title, name).toBe(""); continue; }
      expect(flat.title, name).toMatch(/^There is no technical drawing for .+ yet\. Use Pattern or Body\.$/);
      expect(note.textContent, name).toBe(flat.title);
      flat.click();
      expect(flat.getAttribute("aria-pressed"), name).toBe("false");
      expect(root.querySelector("#view-pattern")!.getAttribute("aria-pressed"), name).toBe("true");
    }
    clickId(root, "garment-tee"); clickId(root, "view-flat");
    expect(flat.getAttribute("aria-pressed")).toBe("true"); expect(note.hidden).toBe(true);
  });
});
