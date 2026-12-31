import "./measurement-rail.css";

export interface MeasurementRailOptions {
  /** Receives only the exact field of a currently present, enabled control. */
  onSelect: (field: string) => void;
}

export interface MeasurementRail {
  refresh(): void;
  dispose(): void;
}

const ROOT_CLASS = "measurement-rail-root";
const TITLE_ID = "measurement-rail-title";
// Option controls carry data-option instead of data-field; ranges would only mirror a field.
const CONTROL_SELECTOR = 'input[data-field]:not([data-option]):not([type="range"])';

const inertRail: MeasurementRail = { refresh() {}, dispose() {} };

/** Only called for elements matching CONTROL_SELECTOR, which requires the attribute. */
function fieldOf(control: HTMLInputElement): string {
  return control.getAttribute("data-field")!;
}

function isInvalid(control: HTMLInputElement): boolean {
  return control.getAttribute("aria-invalid") === "true" || !control.validity.valid;
}

function statusText(text: string): HTMLSpanElement {
  const status = document.createElement("span");
  status.className = "measurement-rail__status";
  status.textContent = text;
  return status;
}

/**
 * A compact, read-only summary of the inspector's actual measurement inputs.
 * The inputs stay the only editable source; this rail reads their raw values
 * and routes a selection back through the parent's existing field focus path.
 */
export function mountMeasurementRail(appRoot: HTMLElement, options: MeasurementRailOptions): MeasurementRail {
  const initialBody = appRoot.querySelector<HTMLElement>("#studio-body");
  if (!initialBody) return inertRail;

  const rail = document.createElement("aside");
  rail.className = "measurement-rail";
  rail.setAttribute("aria-labelledby", TITLE_ID);
  const title = document.createElement("h2");
  title.id = TITLE_ID;
  title.className = "measurement-rail__title";
  title.tabIndex = -1;
  title.textContent = "Measurements";
  const list = document.createElement("ul");
  list.className = "measurement-rail__list";
  rail.append(title, list);

  const rowFields = new Map<HTMLButtonElement, string>();
  let selected: string | null = null;
  let disposed = false;

  const controls = (): HTMLInputElement[] => {
    const panel = appRoot.querySelector<HTMLElement>("#controls-panel");
    if (!panel) return [];
    const seen = new Set<string>();
    return [...panel.querySelectorAll<HTMLInputElement>(CONTROL_SELECTOR)].filter((control) => {
      const field = fieldOf(control);
      if (field === "" || seen.has(field)) return false;
      seen.add(field);
      return true;
    });
  };
  const controlFor = (field: string): HTMLInputElement | undefined =>
    controls().find((control) => fieldOf(control) === field);
  const isMeasurementControl = (target: EventTarget | null): target is HTMLInputElement =>
    target instanceof HTMLInputElement && target.matches(CONTROL_SELECTOR) &&
    target.closest("#controls-panel") !== null && appRoot.contains(target);

  const unitFor = (control: HTMLInputElement, field: string): string => {
    const rangeUnit = control.closest("[data-range-control]")?.getAttribute("data-range-unit")?.trim();
    if (rangeUnit) return rangeUnit;
    const unitLabel = [...appRoot.querySelectorAll<HTMLElement>("#controls-panel [data-field-unit]")]
      .find((element) => element.getAttribute("data-field-unit") === field);
    return unitLabel?.textContent?.trim() ?? "";
  };

  const applySelection = (): void => {
    rowFields.forEach((field, button) => {
      if (field === selected) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    });
  };

  const row = (control: HTMLInputElement): HTMLLIElement => {
    const field = fieldOf(control);
    const label = control.getAttribute("aria-label")?.trim() || field;
    const raw = control.value;
    const unit = unitFor(control, field);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "measurement-rail__row";
    const name = document.createElement("span");
    name.className = "measurement-rail__label";
    name.textContent = label;
    const value = document.createElement("span");
    value.className = "measurement-rail__value";
    if (raw === "") {
      value.classList.add("measurement-rail__value--empty");
      value.textContent = "No value entered";
    } else {
      value.textContent = unit ? `${raw} ${unit}` : raw;
    }
    button.append(name, value);
    if (isInvalid(control)) {
      button.dataset.state = "invalid";
      button.append(statusText("Needs correction"));
    }
    if (control.disabled) {
      button.disabled = true;
      button.append(statusText("Not editable now"));
    }
    rowFields.set(button, field);
    const item = document.createElement("li");
    item.append(button);
    return item;
  };

  const refresh = (): void => {
    if (disposed) return;
    const body = appRoot.querySelector<HTMLElement>("#studio-body");
    if (body && rail.parentElement !== body) body.prepend(rail);
    const active = document.activeElement;
    const focusedField = active instanceof HTMLButtonElement ? rowFields.get(active) : undefined;
    const current = controls();
    rowFields.clear();
    list.replaceChildren(...current.map(row));
    if (isMeasurementControl(active)) selected = fieldOf(active);
    const selectedControl = selected === null ? undefined : current.find((control) => fieldOf(control) === selected);
    if (!selectedControl || selectedControl.disabled) selected = null;
    applySelection();
    rail.hidden = current.length === 0;
    if (focusedField === undefined) return;
    const next = [...rowFields].find(([button, field]) => field === focusedField && !button.disabled)?.[0];
    if (next) next.focus();
    else if (!rail.hidden) title.focus();
  };

  const onClick = (event: Event): void => {
    const button = (event.target as Element).closest("button");
    const field = button ? rowFields.get(button) : undefined;
    if (field === undefined) return;
    const control = controlFor(field);
    if (!control || control.disabled) return;
    options.onSelect(field);
  };

  const onFocusIn = (event: FocusEvent): void => {
    if (!isMeasurementControl(event.target)) return;
    selected = fieldOf(event.target);
    applySelection();
  };

  appRoot.classList.add(ROOT_CLASS);
  rail.addEventListener("click", onClick);
  appRoot.addEventListener("focusin", onFocusIn);
  refresh();

  return {
    refresh,
    dispose() {
      if (disposed) return;
      disposed = true;
      rail.removeEventListener("click", onClick);
      appRoot.removeEventListener("focusin", onFocusIn);
      rowFields.clear();
      rail.remove();
      appRoot.classList.remove(ROOT_CLASS);
    },
  };
}
