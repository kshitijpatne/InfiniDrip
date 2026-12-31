// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { GARMENTS, STANDARD_M, TEE, TSHIRT_SIZES } from "../drafting";
import { DEFAULT_FABRIC } from "../render";
import { STARTER_REGISTRY } from "./starter-registry";
import { mountStudioNavigation } from "./studio-navigation";
import { appShellMarkup } from "./view";

function mountShell(): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = appShellMarkup(STANDARD_M, DEFAULT_FABRIC, TSHIRT_SIZES, TEE.fields);
  document.body.append(root);
  return root;
}

const $ = <T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T => root.querySelector<T>(selector)!;
const navButton = (root: HTMLElement, route: string) => $<HTMLButtonElement>(root, `#studio-navigation [data-studio-route="${route}"]`);
const typeSearch = (root: HTMLElement, value: string): void => {
  const input = $<HTMLInputElement>(root, "#starter-catalog-search");
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};
const visibleItems = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>("#garment-toggle-host [data-catalog-item]")]
  .filter((item) => !item.hidden);

afterEach(() => {
  document.body.replaceChildren();
});

describe("mountStudioNavigation", () => {
  it("leaves an unmanaged shell showing every area with no inert navigation or search", () => {
    const root = mountShell();
    expect($(root, "#studio-navigation").hidden).toBe(true);
    expect($(root, "#starter-catalog-search-group").hidden).toBe(true);
    expect($(root, "#studio-route-projects").hidden).toBe(false);
    expect($(root, "#studio-route-design").hidden).toBe(false);
    expect($(root, "#infini-shell").dataset.studioRoute).toBeUndefined();
  });

  it("opens on Design and switches to Projects with focus on the area heading and the manager expanded", () => {
    const root = mountShell();
    const manager = $(root, "#project-manager-host");
    manager.innerHTML = `<details class="project-manager-details"><summary>Project & styles</summary></details>`;
    const controller = mountStudioNavigation(root);

    expect($(root, "#studio-navigation").hidden).toBe(false);
    expect($(root, "#infini-shell").dataset.studioRoute).toBe("design");
    expect($(root, "#studio-route-projects").hidden).toBe(true);
    expect(navButton(root, "design").getAttribute("aria-current")).toBe("page");

    navButton(root, "projects").click();
    expect($(root, "#infini-shell").dataset.studioRoute).toBe("projects");
    expect($(root, "#studio-route-projects").hidden).toBe(false);
    expect($(root, "#studio-route-design").hidden).toBe(true);
    expect(navButton(root, "projects").getAttribute("aria-current")).toBe("page");
    expect(navButton(root, "design").hasAttribute("aria-current")).toBe(false);
    expect(document.activeElement).toBe($(root, "#studio-projects-title"));
    expect($<HTMLDetailsElement>(root, ".project-manager-details").open).toBe(true);

    // Repeating the active route is a stable no-op apart from returning focus.
    navButton(root, "design").focus();
    navButton(root, "projects").click();
    expect($(root, "#studio-route-projects").hidden).toBe(false);
    expect(document.activeElement).toBe($(root, "#studio-projects-title"));

    controller.navigate("design");
    expect($(root, "#studio-route-design").hidden).toBe(false);
    expect($(root, "#studio-route-projects").hidden).toBe(true);
    // Switching areas never removes the existing hosts the app binds to.
    expect(root.querySelector("#project-manager-host")).toBe(manager);
    controller.dispose();
  });

  it("explains when Projects has no saved-project manager and keeps the shell intact", () => {
    const root = mountShell();
    $(root, "#project-manager-host").hidden = true;
    const controller = mountStudioNavigation(root);
    navButton(root, "projects").click();
    expect($(root, "#studio-route-projects .studio-route-empty").textContent).toContain("Saved projects are unavailable in this session.");
    expect(document.activeElement).toBe($(root, "#studio-projects-title"));
    controller.dispose();
  });

  it("focuses catalog search when the catalog is shown and explains how to reach it otherwise", () => {
    const root = mountShell();
    const controller = mountStudioNavigation(root);
    navButton(root, "catalog").click();
    expect($(root, "#studio-route-design").hidden).toBe(false);
    expect(navButton(root, "catalog").getAttribute("aria-current")).toBe("page");
    expect(document.activeElement).toBe($(root, "#starter-catalog-search"));
    expect($(root, "#studio-navigation-status").textContent).toBe("");

    $(root, "#garment-toggle-host").style.display = "none";
    navButton(root, "design").focus();
    navButton(root, "catalog").click();
    expect(document.activeElement).toBe(navButton(root, "design"));
    expect($(root, "#studio-navigation-status").textContent).toContain("Select Garment in the design steps");
    navButton(root, "design").click();
    expect($(root, "#studio-navigation-status").textContent).toBe("");
    controller.dispose();
  });

  it("ignores clicks outside a known route", () => {
    const root = mountShell();
    const controller = mountStudioNavigation(root);
    navButton(root, "projects").dataset.studioRoute = "settings";
    $<HTMLButtonElement>(root, '#studio-navigation [data-studio-route="settings"]').click();
    $(root, "#studio-navigation-status").click();
    expect($(root, "#infini-shell").dataset.studioRoute).toBe("design");
    expect($(root, "#studio-route-projects").hidden).toBe(true);
    controller.dispose();
  });

  it("opens the existing garment step before focusing a catalog reached from another step", () => {
    const root = mountShell();
    const catalog = $(root, "#garment-toggle-host");
    catalog.style.display = "none";
    let designReady = false;
    const controller = mountStudioNavigation(root, {
      onCatalog: () => { catalog.style.display = ""; },
      onDesign: () => { designReady = !$(root, "#studio-route-design").hidden; },
    });
    navButton(root, "catalog").click();
    expect(document.activeElement).toBe($(root, "#starter-catalog-search"));
    expect($(root, "#studio-navigation-status").textContent).toBe("");
    navButton(root, "design").click();
    expect(designReady).toBe(true);
    controller.dispose();
  });

  it("filters the real registry entries, reports empty results and resets", () => {
    const root = mountShell();
    const controller = mountStudioNavigation(root);
    const total = GARMENTS.length + STARTER_REGISTRY.entries.length;
    expect(visibleItems(root)).toHaveLength(total);

    typeSearch(root, "  HOODIE ");
    const matches = visibleItems(root);
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.every((item) => item.textContent!.toLowerCase().includes("hoodie"))).toBe(true);
    expect($(root, "#starter-catalog-search-status").textContent).toBe(`${matches.length} of ${total} entries match.`);

    typeSearch(root, "zzzz-no-garment");
    expect(visibleItems(root)).toHaveLength(0);
    expect([...root.querySelectorAll<HTMLElement>("#garment-toggle-host [data-catalog-section]")].every((section) => section.hidden)).toBe(true);
    expect($(root, "#starter-catalog-search-status").textContent)
      .toBe(`No garment or starter matches “zzzz-no-garment”. Clear the search to see all ${total} entries.`);

    $<HTMLButtonElement>(root, "#starter-catalog-search-reset").click();
    expect($<HTMLInputElement>(root, "#starter-catalog-search").value).toBe("");
    expect(visibleItems(root)).toHaveLength(total);
    expect($(root, "#starter-catalog-search-status").textContent).toBe("");
    expect(document.activeElement).toBe($(root, "#starter-catalog-search"));

    typeSearch(root, "tee");
    const input = $<HTMLInputElement>(root, "#starter-catalog-search");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    expect(input.value).toBe("tee");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(input.value).toBe("");
    expect(visibleItems(root)).toHaveLength(total);
    const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    input.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(false);
    controller.dispose();
  });

  it("restores the unmanaged shell on dispose and stops responding", () => {
    const root = mountShell();
    const controller = mountStudioNavigation(root);
    navButton(root, "projects").click();
    typeSearch(root, "zzzz");
    controller.dispose();

    expect($(root, "#studio-navigation").hidden).toBe(true);
    expect($(root, "#starter-catalog-search-group").hidden).toBe(true);
    expect($(root, "#studio-route-projects").hidden).toBe(false);
    expect($(root, "#studio-route-design").hidden).toBe(false);
    expect($(root, "#infini-shell").dataset.studioRoute).toBeUndefined();
    expect(root.querySelector("#studio-navigation [aria-current]")).toBeNull();
    expect(visibleItems(root)).toHaveLength(GARMENTS.length + STARTER_REGISTRY.entries.length);

    navButton(root, "projects").click();
    typeSearch(root, "zzzz");
    expect($(root, "#studio-route-design").hidden).toBe(false);
    expect(visibleItems(root)).toHaveLength(GARMENTS.length + STARTER_REGISTRY.entries.length);
  });

  it("returns an inert controller for a root without the shell, and works without catalog search", () => {
    const empty = document.createElement("div");
    const inert = mountStudioNavigation(empty);
    expect(() => { inert.navigate("design"); inert.dispose(); }).not.toThrow();

    const root = mountShell();
    $(root, "#starter-catalog-search-group").remove();
    const controller = mountStudioNavigation(root);
    navButton(root, "catalog").click();
    expect(document.activeElement).toBe($(root, '#garment-toggle-host [aria-pressed="true"]'));
    $(root, "#garment-toggle-host").replaceChildren();
    navButton(root, "catalog").click();
    expect($(root, "#studio-navigation-status").textContent).toBe("");
    controller.dispose();
    expect($(root, "#studio-route-projects").hidden).toBe(false);

    const noCatalog = mountShell();
    $(noCatalog, "#garment-toggle-host").remove();
    const withoutCatalog = mountStudioNavigation(noCatalog);
    navButton(noCatalog, "catalog").click();
    expect($(noCatalog, "#studio-navigation-status").textContent).toContain("Garment step");
    withoutCatalog.dispose();
  });
});
