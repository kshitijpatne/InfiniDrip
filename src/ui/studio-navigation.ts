/**
 * UI-only area switching for the shell rendered by appShellMarkup().
 *
 * It changes which existing area is visible, where focus lands and which
 * catalog entries match a search. It reads no project, draft or store state and
 * uses the existing garment-step action when opening the catalog; it owns no
 * project data and never saves or replaces the working design.
 */
export type StudioRoute = "projects" | "design" | "catalog";

export interface StudioNavigationController {
  navigate(route: StudioRoute): void;
  dispose(): void;
}

export interface StudioNavigationOptions {
  /** Open the existing garment step before presenting its catalog. */
  onCatalog?: () => void;
  onDesign?: () => void;
  onProjects?: () => void;
  /** Projects was left for another area: what it said about the last operation is no longer news. */
  onLeaveProjects?: () => void;
}

const ROUTES: readonly StudioRoute[] = ["projects", "design", "catalog"];

function isRoute(value: string | undefined): value is StudioRoute {
  return ROUTES.includes(value as StudioRoute);
}

function normalise(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLocaleLowerCase();
}

/** Call once after the shell HTML is mounted; dispose() restores the unmanaged shell. */
export function mountStudioNavigation(root: HTMLElement, options: StudioNavigationOptions = {}): StudioNavigationController {
  const nav = root.querySelector<HTMLElement>("#studio-navigation");
  const shell = root.querySelector<HTMLElement>("#infini-shell");
  const projectsPanel = root.querySelector<HTMLElement>("#studio-route-projects");
  const projectsTitle = root.querySelector<HTMLElement>("#studio-projects-title");
  const designPanel = root.querySelector<HTMLElement>("#studio-route-design");
  if (!nav || !shell || !projectsPanel || !projectsTitle || !designPanel) return { navigate: () => undefined, dispose: () => undefined };

  const status = nav.querySelector<HTMLElement>("#studio-navigation-status")!;
  const catalog = root.querySelector<HTMLElement>("#garment-toggle-host");
  const searchGroup = root.querySelector<HTMLElement>("#starter-catalog-search-group");
  const search = root.querySelector<HTMLInputElement>("#starter-catalog-search");
  const searchStatus = root.querySelector<HTMLElement>("#starter-catalog-search-status");

  const catalogShown = (): boolean => catalog !== null && !catalog.hidden && catalog.style.display !== "none";

  const show = (route: StudioRoute): void => {
    shell.dataset.studioRoute = route;
    projectsPanel.hidden = route !== "projects";
    designPanel.hidden = route === "projects";
    nav.querySelectorAll<HTMLButtonElement>("[data-studio-route]").forEach((button) => {
      if (button.dataset.studioRoute === route) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    status.textContent = "";
  };

  const select = (route: StudioRoute): void => {
    if (shell.dataset.studioRoute === "projects" && route !== "projects") options.onLeaveProjects?.();
    show(route);
    if (route === "projects") {
      // The project area is only useful expanded; ProjectManager renders its detail on toggle.
      const details = projectsPanel.querySelector<HTMLDetailsElement>(".project-manager-details");
      if (details) details.open = true;
      projectsTitle.tabIndex = -1;
      options.onProjects?.();
      projectsTitle.focus();
    } else if (route === "design") {
      options.onDesign?.();
    } else if (route === "catalog") {
      options.onCatalog?.();
      if (!catalogShown()) {
        status.textContent = "The garment catalog belongs to the Garment step. Select Garment in the design steps to change the garment.";
        return;
      }
      (searchReady ? search! : catalog!.querySelector<HTMLElement>("[aria-pressed=\"true\"], button"))?.focus();
    }
  };

  const applySearch = (): void => {
    const query = normalise(search!.value);
    const all = [...catalog!.querySelectorAll<HTMLElement>("[data-catalog-item]")];
    let shown = 0;
    for (const item of all) {
      const match = query === "" || normalise(item.textContent!).includes(query);
      item.hidden = !match;
      if (match) shown += 1;
    }
    catalog!.querySelectorAll<HTMLElement>("[data-catalog-section]").forEach((section) => {
      section.hidden = query !== "" && !section.querySelector("[data-catalog-item]:not([hidden])");
    });
    searchStatus!.textContent = query === ""
      ? ""
      : shown === 0
        ? `No garment or starter matches “${search!.value.trim()}”. Clear the search to see all ${all.length} entries.`
        : `${shown} of ${all.length} entries match.`;
  };

  const resetSearch = (): void => {
    search!.value = "";
    applySearch();
    search!.focus();
  };

  const onNavClick = (event: Event): void => {
    const route = (event.target as Element).closest<HTMLElement>("[data-studio-route]")?.dataset.studioRoute;
    if (!isRoute(route)) return;
    select(route);
  };
  const onSearchKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && search!.value !== "") {
      event.preventDefault();
      resetSearch();
    }
  };
  const resetButton = root.querySelector<HTMLButtonElement>("#starter-catalog-search-reset");
  const searchReady = catalog !== null && searchGroup !== null && search !== null && searchStatus !== null && resetButton !== null;

  nav.hidden = false;
  nav.addEventListener("click", onNavClick);
  if (searchReady) {
    searchGroup.hidden = false;
    search.addEventListener("input", applySearch);
    search.addEventListener("keydown", onSearchKey);
    resetButton.addEventListener("click", resetSearch);
  }
  show("design");

  return {
    navigate: select,
    dispose: () => {
      nav.removeEventListener("click", onNavClick);
      nav.hidden = true;
      status.textContent = "";
      nav.querySelectorAll("[aria-current]").forEach((button) => button.removeAttribute("aria-current"));
      delete shell.dataset.studioRoute;
      projectsPanel.hidden = false;
      designPanel.hidden = false;
      if (searchReady) {
        search.removeEventListener("input", applySearch);
        search.removeEventListener("keydown", onSearchKey);
        resetButton.removeEventListener("click", resetSearch);
        search.value = "";
        applySearch();
        searchGroup.hidden = true;
      }
    },
  };
}
