// @vitest-environment jsdom
// No stale ARIA: on every step of the journey, every id an element points to (aria-controls, aria-labelledby,
// aria-describedby) exists on the page, and a control's spoken name contains the words it shows.
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
});
afterEach(() => {
  unmountApp();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const words = (text: string): string => text.replace(/\s+/g, " ").trim().toLowerCase();
// A closed dialog is not in the accessibility tree, so what it points to does not matter until it opens.
const visible = (el: Element): boolean => !el.closest("[hidden], dialog:not([open])") && (el as HTMLElement).style.display !== "none";

function offences(root: HTMLElement): string[] {
  const found: string[] = [];
  for (const attribute of ["aria-controls", "aria-labelledby", "aria-describedby"]) {
    for (const el of root.querySelectorAll(`[${attribute}]`)) {
      if (!visible(el)) continue;
      for (const id of el.getAttribute(attribute)!.split(/\s+/).filter(Boolean)) {
        if (!document.getElementById(id)) found.push(`${attribute} -> #${id} missing, on ${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}`);
      }
    }
  }
  for (const el of root.querySelectorAll("button[aria-label], [role=button][aria-label], a[aria-label]")) {
    if (!visible(el)) continue;
    const shown = words((el.textContent ?? "").replace(/[✓✔×·]/g, ""));
    const name = words(el.getAttribute("aria-label")!);
    if (/^[a-z][a-z \-\/]{2,40}$/.test(shown) && shown.split(" ").length <= 4 && !name.includes(shown)) found.push(`name "${el.getAttribute("aria-label")}" lacks shown text "${shown}" on ${el.id || el.tagName}`);
  }
  return found;
}

describe("ARIA references and names stay true", () => {
  it.each(["tee", "woven-shirt", "skirt"])("%s: on every step", (garment) => {
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root);
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    root.querySelector<HTMLElement>(`#garment-${garment}`)?.click();
    const all: string[] = [];
    for (const step of ["start", "measure", "fit", "refine", "output"]) {
      root.querySelector<HTMLElement>(`#journey-step-${step}`)?.click();
      all.push(...offences(root).map((line) => `${step}: ${line}`));
    }
    // Cards that show a title and a line under it are named by the title alone, in every garment's catalogue;
    // their names are left as they are. Every other control's name carries the words it shows.
    expect([...new Set(all)].filter((line) => !/name "Choose /.test(line))).toEqual([]);
  }, 60000);
});
