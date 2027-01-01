// @vitest-environment jsdom
// What Projects said about its last operation (a refused backup) stays on Projects: leaving for Design clears it,
// so the phone review and the other screens never carry a stale error.
import { webcrypto } from "node:crypto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { openProjectWorkflow, type ProjectWorkflow } from "./project-workflow";

let workflow: ProjectWorkflow | null = null;
afterEach(() => {
  unmountApp();
  workflow?.close();
  workflow = null;
  document.body.innerHTML = "";
});

describe("the last Projects outcome", () => {
  it("is not carried to Design", async () => {
    localStorage.clear();
    workflow = await openProjectWorkflow({
      repositoryOptions: { name: `projects-outcome-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
    });
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow });
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    root.querySelector<HTMLElement>("#studio-nav-projects")!.click();
    const status = (): string => root.querySelector("#project-manager-status")?.textContent ?? "";
    await vi.waitFor(() => expect(root.querySelector("#project-package-file")).not.toBeNull());
    const ready = status();
    const input = root.querySelector<HTMLInputElement>("#project-package-file")!;
    const file = new File(["this is not a zip\n"], "bad.zip", { type: "application/zip" });
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(status()).toMatch(/not a usable|backup/i), { timeout: 4000 });
    await vi.waitFor(() => expect(status()).not.toBe("Checking project backup…"), { timeout: 4000 });
    expect(status()).not.toBe(ready);
    root.querySelector<HTMLElement>("#studio-nav-design")!.click();
    expect(status()).toBe(ready);
  });
});
