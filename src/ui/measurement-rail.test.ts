// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { STANDARD_M, type GarmentOption } from "../drafting";
import { controlsMarkup } from "./view";
import { mountMeasurementRail, type MeasurementRail } from "./measurement-rail";

const rails: MeasurementRail[] = [];

afterEach(() => {
  rails.splice(0).forEach((rail) => rail.dispose());
  document.body.innerHTML = "";
});

const SEAM_OPTION = {
  id: "seamAllowance", label: "Seam allowance", unit: "cm", min: 0.5, max: 3, step: 0.1, defaultValue: 1,
} as GarmentOption;

/** The real inspector markup: measurement inputs plus a construction option control. */
function shell(fields: Parameters<typeof controlsMarkup>[1] = ["chest", "length"], recipe = "tee"): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = `<div id="studio-body"><aside id="studio-inspector">` +
    `${controlsMarkup(STANDARD_M, fields, [SEAM_OPTION], {}, recipe)}</aside>` +
    `<div id="infini-workspace"><input id="outside" data-field="outside" aria-label="Outside panel"/></div></div>`;
  document.body.append(root);
  return root;
}

function mount(root: HTMLElement, onSelect = vi.fn()): { rail: MeasurementRail; onSelect: typeof onSelect } {
  const rail = mountMeasurementRail(root, { onSelect });
  rails.push(rail);
  return { rail, onSelect };
}

const aside = (root: HTMLElement): HTMLElement => root.querySelector<HTMLElement>(".measurement-rail")!;
const rows = (root: HTMLElement): HTMLButtonElement[] =>
  [...root.querySelectorAll<HTMLButtonElement>(".measurement-rail__row")];
const row = (root: HTMLElement, label: string): HTMLButtonElement =>
  rows(root).find((button) => button.querySelector(".measurement-rail__label")!.textContent === label)!;
const control = (root: HTMLElement, field: string): HTMLInputElement =>
  [...root.querySelectorAll<HTMLInputElement>("#controls-panel input[data-field]")]
    .find((input) => input.getAttribute("data-field") === field)!;
const rowText = (button: HTMLButtonElement): string[] =>
  [...button.children].map((child) => child.textContent!);

/** Replaces the inspector the way the app does when the model or recipe changes. */
function replacePanel(root: HTMLElement, markup: string): void {
  root.querySelector("#controls-panel")!.outerHTML = markup;
}

describe("measurement rail mounting", () => {
  it("prepends a labelled rail built only from the actual inspector measurement inputs", () => {
    const root = shell();
    mount(root);

    const body = root.querySelector("#studio-body")!;
    expect(body.firstElementChild).toBe(aside(root));
    expect(root.classList.contains("measurement-rail-root")).toBe(true);
    expect(aside(root).getAttribute("aria-labelledby")).toBe("measurement-rail-title");
    expect(aside(root).querySelector("h2")!.textContent).toBe("Measurements");
    expect(aside(root).hidden).toBe(false);
    // The option control and the input outside #controls-panel are not measurements.
    expect(rows(root).map(rowText)).toEqual([
      [control(root, "chest").getAttribute("aria-label"), "100 cm"],
      [control(root, "length").getAttribute("aria-label"), "70 cm"],
    ]);
    expect(aside(root).querySelectorAll("input, select, textarea")).toHaveLength(0);
  });

  it("returns an inert handle and changes nothing when the studio body is absent", () => {
    const root = document.createElement("div");
    root.innerHTML = controlsMarkup(STANDARD_M, ["chest"], [], {}, "tee");
    document.body.append(root);
    const before = root.innerHTML;

    const { rail } = mount(root);
    rail.refresh();
    rail.dispose();

    expect(root.innerHTML).toBe(before);
    expect(root.classList.contains("measurement-rail-root")).toBe(false);
  });

  it("stays hidden while there are no measurement controls and appears once they exist", () => {
    const root = document.createElement("div");
    root.innerHTML = `<div id="studio-body"><aside id="studio-inspector"></aside></div>`;
    document.body.append(root);
    const { rail } = mount(root);

    expect(aside(root).hidden).toBe(true);
    expect(rows(root)).toHaveLength(0);

    root.querySelector("#studio-inspector")!.innerHTML = controlsMarkup(STANDARD_M, ["hip"], [], {}, "skirt");
    rail.refresh();
    expect(aside(root).hidden).toBe(false);
    expect(rows(root)).toHaveLength(1);
  });

  it("reattaches to a replacement studio body on refresh", () => {
    const root = shell();
    const { rail } = mount(root);
    const replacement = document.createElement("div");
    replacement.id = "studio-body";
    replacement.innerHTML = `<aside id="studio-inspector">${controlsMarkup(STANDARD_M, ["neck"], [], {}, "tee")}</aside>`;
    root.querySelector("#studio-body")!.replaceWith(replacement);

    rail.refresh();

    expect(replacement.firstElementChild).toBe(aside(root));
    expect(rows(root)).toHaveLength(1);
  });

  it("disposes once, restoring the root and ignoring later refreshes", () => {
    const root = shell();
    const { rail } = mount(root);
    const retained = aside(root);

    rail.dispose();
    rail.dispose();
    rail.refresh();

    expect(root.contains(retained)).toBe(false);
    expect(root.querySelector(".measurement-rail")).toBeNull();
    expect(root.classList.contains("measurement-rail-root")).toBe(false);
  });
});

describe("measurement rail values", () => {
  it("shows the raw current input text, including empty, unclamped and invalid values", () => {
    const root = shell();
    const { rail } = mount(root);
    const chest = control(root, "chest");
    const length = control(root, "length");
    const chestLabel = chest.getAttribute("aria-label")!;
    const lengthLabel = length.getAttribute("aria-label")!;

    chest.value = "";
    length.value = "999.50";
    length.setAttribute("aria-invalid", "true");
    rail.refresh();

    expect(rowText(row(root, chestLabel))).toEqual([chestLabel, "No value entered"]);
    expect(rowText(row(root, lengthLabel))).toEqual([lengthLabel, "999.50 cm", "Needs correction"]);
    expect(row(root, lengthLabel).dataset.state).toBe("invalid");
    // The rail only reads; the actual controls keep the user's raw text.
    expect(chest.value).toBe("");
    expect(length.value).toBe("999.50");
  });

  it("uses native validity even when the app has not marked the field", () => {
    const root = shell();
    const { rail } = mount(root);
    const chest = control(root, "chest");
    const label = chest.getAttribute("aria-label")!;
    chest.value = "-4";
    rail.refresh();

    expect(chest.hasAttribute("aria-invalid")).toBe(false);
    expect(chest.validity.rangeUnderflow).toBe(true);
    expect(rowText(row(root, label))).toEqual([label, "-4 cm", "Needs correction"]);
  });

  it("makes disabled underlying fields visibly unavailable and not selectable", () => {
    const root = shell();
    const { rail, onSelect } = mount(root);
    const chest = control(root, "chest");
    const label = chest.getAttribute("aria-label")!;
    chest.disabled = true;
    rail.refresh();

    const button = row(root, label);
    expect(button.disabled).toBe(true);
    expect(rowText(button)).toEqual([label, "100 cm", "Not editable now"]);
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("renders weird identities and hostile labels as plain text with the actual unit markup", () => {
    const root = document.createElement("div");
    const hostile = `<img src=x onerror="alert(1)"> Waist "front" & back`;
    root.innerHTML = `<div id="studio-body"><section id="controls-panel">` +
      `<span data-range-control="a" data-range-unit=" in "><input data-field="a&quot;]{x}"/></span>` +
      `<input data-field="b c"/><span data-field-unit="b c">mm</span>` +
      `<input data-field="d" aria-label="   "/>` +
      `<input data-field=""/><input data-field="a&quot;]{x}" aria-label="Duplicate"/>` +
      `<input data-field="r" type="range"/><input data-field="o" data-option="o"/>` +
      `</section></div>`;
    document.body.append(root);
    control(root, `a"]{x}`).setAttribute("aria-label", hostile);
    control(root, `a"]{x}`).value = "31";
    control(root, "b c").value = "<b>12</b>";
    control(root, "d").value = "5";
    const { onSelect } = mount(root);

    expect(rows(root).map(rowText)).toEqual([[hostile, "31 in"], ["b c", "<b>12</b> mm"], ["d", "5"]]);
    expect(aside(root).querySelector("img, b")).toBeNull();

    row(root, hostile).click();
    row(root, "b c").click();
    expect(onSelect.mock.calls).toEqual([[`a"]{x}`], ["b c"]]);
  });
});

describe("measurement rail selection", () => {
  it("routes a row click with the exact field and leaves the actual control untouched", () => {
    const root = shell();
    const { onSelect } = mount(root);
    const chest = control(root, "chest");
    const inputs = vi.fn();
    chest.addEventListener("input", inputs);
    chest.addEventListener("change", inputs);

    row(root, chest.getAttribute("aria-label")!).click();

    expect(onSelect.mock.calls).toEqual([["chest"]]);
    expect(inputs).not.toHaveBeenCalled();
    expect(chest.value).toBe("100");
  });

  it("ignores forged, stale, removed-field and disposed clicks", () => {
    const root = shell();
    const { rail, onSelect } = mount(root);
    const chestLabel = control(root, "chest").getAttribute("aria-label")!;
    const lengthLabel = control(root, "length").getAttribute("aria-label")!;

    const forged = document.createElement("button");
    forged.className = "measurement-rail__row";
    forged.dataset.field = "chest";
    aside(root).querySelector("ul")!.append(forged);
    forged.click();
    aside(root).querySelector("h2")!.click();

    // The row was built before the control disappeared or became disabled.
    control(root, "length").remove();
    row(root, lengthLabel).click();
    control(root, "chest").disabled = true;
    row(root, chestLabel).click();

    control(root, "chest").disabled = false;
    const beforeRefresh = row(root, chestLabel);
    rail.refresh();
    beforeRefresh.click();
    const current = row(root, chestLabel);
    rail.dispose();
    current.click();

    expect(onSelect).not.toHaveBeenCalled();
  });

  it("marks the row whose actual control has focus, without reacting to other inputs", () => {
    const root = shell();
    mount(root);
    const chestLabel = control(root, "chest").getAttribute("aria-label")!;
    const lengthLabel = control(root, "length").getAttribute("aria-label")!;

    control(root, "length").focus();
    expect(row(root, lengthLabel).getAttribute("aria-current")).toBe("true");

    control(root, "chest").focus();
    expect(row(root, chestLabel).getAttribute("aria-current")).toBe("true");
    expect(row(root, lengthLabel).hasAttribute("aria-current")).toBe(false);

    root.querySelector<HTMLInputElement>("#outside")!.focus();
    root.querySelector<HTMLInputElement>('[data-option="seamAllowance"]')!.focus();
    expect(rows(root).filter((button) => button.hasAttribute("aria-current"))).toEqual([row(root, chestLabel)]);
  });

  it("keeps selection and row focus across recipe replacement while the field still exists", () => {
    const root = shell(["chest", "length"]);
    const { rail } = mount(root);
    control(root, "length").focus();
    const lengthLabel = control(root, "length").getAttribute("aria-label")!;
    row(root, lengthLabel).focus();

    replacePanel(root, controlsMarkup({ ...STANDARD_M, length: 74 }, ["length", "neck"], [], {}, "tee"));
    rail.refresh();

    const replaced = row(root, control(root, "length").getAttribute("aria-label")!);
    expect(rowText(replaced)[1]).toBe("74 cm");
    expect(replaced.getAttribute("aria-current")).toBe("true");
    expect(document.activeElement).toBe(replaced);
  });

  it("adopts the actual focused control on refresh and clears obsolete selection", () => {
    const root = shell(["chest", "length"]);
    const { rail } = mount(root);
    control(root, "chest").focus();
    const chestLabel = control(root, "chest").getAttribute("aria-label")!;
    row(root, chestLabel).focus();

    replacePanel(root, controlsMarkup(STANDARD_M, ["hip", "waist"], [], {}, "skirt"));
    rail.refresh();

    expect(rows(root).some((button) => button.hasAttribute("aria-current"))).toBe(false);
    // The focused row's field is gone, so focus stays inside the rail on its heading.
    expect(document.activeElement).toBe(aside(root).querySelector("h2"));

    control(root, "hip").focus();
    root.querySelector<HTMLInputElement>("#outside")!.focus();
    control(root, "hip").disabled = true;
    rail.refresh();
    expect(rows(root).some((button) => button.hasAttribute("aria-current"))).toBe(false);
  });

  it("selects an already focused control at mount", () => {
    const root = shell();
    control(root, "length").focus();
    mount(root);

    expect(row(root, control(root, "length").getAttribute("aria-label")!).getAttribute("aria-current")).toBe("true");
  });

  it("moves focus from a row that became disabled to the rail heading", () => {
    const root = shell(["chest"]);
    const { rail } = mount(root);
    const label = control(root, "chest").getAttribute("aria-label")!;
    row(root, label).focus();

    control(root, "chest").disabled = true;
    rail.refresh();

    expect(document.activeElement).toBe(aside(root).querySelector("h2"));
  });

  it("hides without forcing focus when the focused row's controls all disappear", () => {
    const root = shell(["chest"]);
    const { rail } = mount(root);
    const focused = row(root, control(root, "chest").getAttribute("aria-label")!);
    focused.focus();

    root.querySelector("#controls-panel")!.remove();
    rail.refresh();

    expect(aside(root).hidden).toBe(true);
    expect(rows(root)).toHaveLength(0);
    expect(document.activeElement).not.toBe(aside(root).querySelector("h2"));
  });

  it("leaves focus alone when it was not on a rail row", () => {
    const root = shell();
    const { rail } = mount(root);
    const outside = root.querySelector<HTMLInputElement>("#outside")!;
    outside.focus();

    rail.refresh();

    expect(document.activeElement).toBe(outside);
  });
});
