// @vitest-environment jsdom
import { showField } from "../../test-support/maker-field";
import { afterEach, describe, expect, it } from "vitest";
import { mountApp, unmountApp } from "./app";

const mountedRoots: HTMLElement[] = [];

afterEach(() => {
  unmountApp();
  document.body.innerHTML = "";
  localStorage.clear();
  mountedRoots.length = 0;
});

function mount(garment?: string): HTMLElement {
  const root = document.createElement("div");
  document.body.append(root);
  mountApp(root);
  mountedRoots.push(root);
  root.querySelector<HTMLElement>("#welcome-start")?.click();
  if (garment) root.querySelector<HTMLElement>(`#garment-${garment}`)!.click();
  root.querySelector<HTMLElement>("#journey-step-measure")?.click();
  return root;
}

const input = (root: HTMLElement, field: string): HTMLInputElement =>
  root.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)!;
const slot = (root: HTMLElement, field: string): string => {
  showField(root, input(root, field));
  return root.querySelector<HTMLElement>(`#error-${field}`)?.textContent ?? "";
};
const type = (root: HTMLElement, field: string, value: string): void => {
  const el = input(root, field);
  showField(root, el);
  el.focus();
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
};
/** A typed value followed by blur: the commit. */
const commit = (root: HTMLElement, field: string, value: string): void => {
  type(root, field, value);
  const el = input(root, field);
  el.dispatchEvent(new Event("change", { bubbles: true }));
  el.blur();
};
const click = (root: HTMLElement, id: string): void => root.querySelector<HTMLElement>(`#${id}`)!.click();
const nextDisabled = (root: HTMLElement): boolean => root.querySelector<HTMLButtonElement>("#journey-next")!.disabled;
const savedRecord = (): { measurements: Record<string, number> } =>
  JSON.parse(localStorage.getItem("patternworks_save_v1")!);

describe.each([
  ["tank", "The armhole reaches the hem. Make the armhole shallower or lengthen the tank."],
  ["fitted", "Target underarm drop is the same as Length (40 cm), so there is no room for the bust dart. Reduce Target underarm drop below 40 cm, or increase Length."],
])("%s: the underarm cannot reach the hem", (garment, sentence) => {
  it("refuses at the field whose commit tipped the rule, and Undo and Redo move it with the step", () => {
    const root = mount(garment);
    commit(root, "length", "40");
    expect(slot(root, "armholeDepth")).toBe("");
    commit(root, "armholeDepth", "40");
    expect(slot(root, "armholeDepth")).toBe(sentence);
    expect(input(root, "armholeDepth").getAttribute("aria-invalid")).toBe("true");
    expect(input(root, "armholeDepth").getAttribute("aria-describedby")).toContain("error-armholeDepth");
    expect(input(root, "length").getAttribute("aria-invalid")).toBe("false");
    expect(nextDisabled(root)).toBe(true);
    expect(root.querySelector("#canvas-host")!.innerHTML).not.toContain("NaN");

    click(root, "undo-pattern");
    expect(input(root, "armholeDepth").closest("fieldset")?.hidden).toBe(false);
    expect(input(root, "armholeDepth").value).not.toBe("40");
    expect(slot(root, "armholeDepth")).toBe("");
    expect(input(root, "armholeDepth").getAttribute("aria-invalid")).toBe("false");
    click(root, "redo-pattern");
    expect(input(root, "armholeDepth").closest("fieldset")?.hidden).toBe(false);
    expect(slot(root, "armholeDepth")).toBe(sentence);
  });

  it("puts the refusal on Length when Length is what tipped it, and keeps it there while the drop is edited", () => {
    const root = mount(garment);
    commit(root, "armholeDepth", "40");
    expect(slot(root, "armholeDepth")).not.toBe(sentence);
    commit(root, "length", "40");
    expect(slot(root, "length")).toBe(sentence);
    expect(slot(root, "armholeDepth")).not.toBe(sentence);
    expect(input(root, "length").getAttribute("aria-invalid")).toBe("true");
    commit(root, "armholeDepth", "40");
    expect(slot(root, "length")).toBe(sentence);
    commit(root, "length", "41");
    expect(slot(root, "length")).not.toBe(sentence);
  });

  it("opens a saved refusal intact, on the repair field, with Save never blocked", () => {
    const root = mount(garment);
    commit(root, "length", "40");
    commit(root, "armholeDepth", "40");
    click(root, "save-pattern");
    expect(savedRecord().measurements).toMatchObject({ length: 40, armholeDepth: 40 });
    unmountApp();
    document.body.innerHTML = "";
    const reopened = mount();
    expect(input(reopened, "length").value).toBe("40");
    expect(input(reopened, "armholeDepth").value).toBe("40");
    expect(slot(reopened, "armholeDepth")).toBe(sentence);
    expect(slot(reopened, "length")).not.toBe(sentence);
    expect(input(reopened, "armholeDepth").getAttribute("aria-invalid")).toBe("true");
    expect(reopened.querySelector("#canvas-host")!.innerHTML).not.toContain("NaN");
  });
});

describe("a field with its own range refusal is not also blamed for the pair", () => {
  it("accepts a 40 cm Tank with a 30 cm drop without an adult-range warning", () => {
    const root = mount("tank");
    commit(root, "length", "40");
    commit(root, "armholeDepth", "30");
    expect(slot(root, "length")).toBe("");
    expect(input(root, "length").hasAttribute("data-outside-range")).toBe(false);
    expect(nextDisabled(root)).toBe(false);
  });

  it("Length 30 is a range refusal and the pair sentence steps aside", () => {
    const root = mount("tank");
    commit(root, "length", "40");
    commit(root, "armholeDepth", "40");
    expect(slot(root, "armholeDepth")).toBe("The armhole reaches the hem. Make the armhole shallower or lengthen the tank.");
    commit(root, "length", "30");
    expect(slot(root, "length")).toContain("enter a number from 40 to 100");
    expect(root.textContent).not.toContain("The armhole reaches the hem. Make the armhole shallower or lengthen the tank.");
    expect(input(root, "armholeDepth").value).toBe("40");
  });
});

describe("Woven shirt: the hip line stays above the hem", () => {
  const sentence = (cm: string): string =>
    `The hip line falls ${cm} cm below the hem. Increase Length, or reduce Target underarm drop or Hip depth.`;

  it("refuses Length 54 and accepts 55 at drop 24 and hip depth 20, on the Length field", () => {
    const root = mount("woven-shirt");
    commit(root, "armholeDepth", "24");
    commit(root, "hipDepth", "20");
    commit(root, "length", "54");
    expect(slot(root, "length")).toBe(sentence("0.50"));
    expect(input(root, "length").getAttribute("aria-invalid")).toBe("true");
    expect(nextDisabled(root)).toBe(true);
    commit(root, "length", "55");
    expect(slot(root, "length")).toBe("");
    expect(input(root, "length").getAttribute("aria-invalid")).toBe("false");
    click(root, "undo-pattern");
    expect(input(root, "length").value).not.toBe("55");
  });

  it("opens a saved refusal on Hip depth, the repair field", () => {
    const root = mount("woven-shirt");
    commit(root, "armholeDepth", "24");
    commit(root, "hipDepth", "20");
    commit(root, "length", "54");
    click(root, "save-pattern");
    expect(savedRecord().measurements).toMatchObject({ length: 54, armholeDepth: 24, hipDepth: 20 });
    unmountApp();
    document.body.innerHTML = "";
    const reopened = mount();
    expect(input(reopened, "length").value).toBe("54");
    expect(slot(reopened, "hipDepth")).toBe(sentence("0.50"));
    expect(slot(reopened, "length")).not.toBe(sentence("0.50"));
    expect(input(reopened, "hipDepth").getAttribute("aria-invalid")).toBe("true");
  });
});

describe("a number still being typed", () => {
  it("does not reach the design, Undo or the saved record until it is a usable number", () => {
    const root = mount("tank");
    commit(root, "chest", "100");
    const undoCountBefore = root.querySelector<HTMLButtonElement>("#undo-pattern")!.disabled;
    for (const partial of ["", "9"]) {
      type(root, "chest", partial);
      expect(input(root, "chest").value).toBe(partial);
      expect(nextDisabled(root)).toBe(true);
      expect(input(root, "chest").getAttribute("aria-invalid")).toBe("false");
      expect(slot(root, "chest")).toContain("enter a number from 60 to 160");
    }
    expect(root.querySelector<HTMLButtonElement>("#undo-pattern")!.disabled).toBe(undoCountBefore);
    // A Save while text is half-typed refuses it and writes nothing (never the old number in its place).
    click(root, "save-pattern");
    expect(root.querySelector("#persist-status")!.textContent).toContain("Save failed");
    expect(localStorage.getItem("patternworks_save_v1")).toBeNull();

    type(root, "chest", "96");
    expect(slot(root, "chest")).toBe("");
    expect(nextDisabled(root)).toBe(false);
    input(root, "chest").dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    click(root, "undo-pattern");
    expect(input(root, "chest").value).toBe("100");
    click(root, "redo-pattern");
    expect(input(root, "chest").value).toBe("96");
  });

  it("a blank committed on blur is refused at the field and the last number is kept", () => {
    const root = mount("tank");
    commit(root, "chest", "100");
    commit(root, "chest", "");
    expect(slot(root, "chest")).toContain("enter a number from 60 to 160");
    expect(input(root, "chest").getAttribute("aria-invalid")).toBe("true");
    // Save refuses it visibly and writes nothing, in particular not the old number in its place.
    click(root, "save-pattern");
    expect(root.querySelector("#persist-status")!.textContent).toContain("Save failed: Chest: enter a number from 60 to 160.");
    expect(localStorage.getItem("patternworks_save_v1")).toBeNull();
    commit(root, "chest", "101");
    expect(slot(root, "chest")).toBe("");
    expect(input(root, "chest").getAttribute("aria-invalid")).toBe("false");
  });

  it("an out-of-range number committed on blur is a range refusal, stored as typed", () => {
    const root = mount("tank");
    commit(root, "chest", "9");
    expect(slot(root, "chest")).toContain("enter a number from 60 to 160");
    expect(input(root, "chest").getAttribute("aria-invalid")).toBe("true");
  });

  it("one typed edit is one Undo step, however fast it is typed", () => {
    const root = mount("woven-shirt");
    commit(root, "chest", "100");
    for (const step of ["1", "10", "104"]) type(root, "chest", step);
    input(root, "chest").dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    click(root, "undo-pattern");
    expect(input(root, "chest").value).toBe("100");
  });
});
