// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectRepositoryError } from "./project-repository";
import {
  renderStartupRecovery,
  startWithRecovery,
  startupFailureDetail,
  startupFailureExplanation,
  type StartupAttempt,
} from "./startup-recovery";

const DEFAULT_COPY = "InfiniDrip couldn't finish opening the projects stored on this device. " +
  "Retry repeats the normal opening steps and doesn't clear anything stored here.";

function host(): HTMLDivElement {
  const root = document.createElement("div");
  document.body.append(root);
  return root;
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

afterEach(() => { document.body.replaceChildren(); });

describe("startup failure copy", () => {
  it.each([
    ["blocked", "Another InfiniDrip tab or window is keeping project storage busy. Close the other InfiniDrip tabs or windows, then retry."],
    ["unsupported-version", "Project storage on this device uses a version this copy of InfiniDrip can't read. Open the latest InfiniDrip, then retry."],
    ["quota-exceeded", "This device is out of space for project storage. Free some space, then retry."],
  ] as const)("gives specific advice for the known %s repository code", (code, copy) => {
    expect(startupFailureExplanation(new ProjectRepositoryError(code, "raw"))).toBe(copy);
  });

  it.each([
    ["an unavailable repository", new ProjectRepositoryError("unavailable", "IndexedDB is not available in this application context.")],
    ["a transaction failure", new ProjectRepositoryError("transaction", "raw")],
    ["invalid database configuration", new ProjectRepositoryError("invalid-data", "Project database name or requested version is invalid.")],
    ["a generic error", new Error("blocked")],
    ["a thrown string", "blocked"],
  ])("uses the accurate default for %s instead of guessing a cause", (_label, error) => {
    expect(startupFailureExplanation(error)).toBe(DEFAULT_COPY);
  });

  it("formats technical detail for each thrown value without stringifying unsafe objects", () => {
    expect(startupFailureDetail(new ProjectRepositoryError("blocked", "Close other InfiniDrip tabs, then retry opening project storage.")))
      .toBe("ProjectRepositoryError (blocked)\nClose other InfiniDrip tabs, then retry opening project storage.");
    expect(startupFailureDetail(new RangeError("bad size"))).toBe("RangeError\nbad size");
    expect(startupFailureDetail("plain failure")).toBe("plain failure");
    expect(startupFailureDetail(Object.create(null))).toBe("Non-error value (object)");
    expect(startupFailureDetail(undefined)).toBe("Non-error value (undefined)");
    const opaque = Object.defineProperty({}, Symbol.toStringTag, { get: () => { throw new Error("Unavailable detail"); } });
    expect(startupFailureDetail(opaque)).toBe("Non-error value (object)");
  });
});

describe("startup recovery screen", () => {
  it("renders a labelled, focused screen with closed plain-text details and no raw error in the main copy", () => {
    const root = host();
    root.innerHTML = "<p>previous</p>";
    renderStartupRecovery(root, new Error("<img src=x onerror=alert(1)>"), vi.fn());

    const main = root.querySelector("main")!;
    expect(root.children).toHaveLength(1);
    expect(main.getAttribute("aria-labelledby")).toBe("startup-recovery-title");
    const heading = main.querySelector("h1")!;
    expect(heading.id).toBe("startup-recovery-title");
    expect(heading.textContent).toBe("Can't open local projects");
    expect(document.activeElement).toBe(heading);
    expect(main.querySelector(".startup-recovery-eyebrow")!.textContent).toBe("Project storage");
    expect(main.querySelector(".startup-recovery-lead")!.textContent).toBe(DEFAULT_COPY);
    const retry = main.querySelector<HTMLButtonElement>("button")!;
    expect(retry.type).toBe("button");
    expect(retry.textContent).toBe("Retry");
    expect(retry.getAttribute("aria-describedby")).toBe("startup-recovery-status");
    expect(main.querySelector("#startup-recovery-status")!.getAttribute("role")).toBe("status");
    const details = main.querySelector("details")!;
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")!.textContent).toBe("Technical details");
    expect(details.querySelector("pre")!.textContent).toBe("Error\n<img src=x onerror=alert(1)>");
    expect(main.querySelector("img")).toBeNull();
    expect(main.textContent).not.toContain("not intentionally replaced");
  });

  it("ignores repeated Retry presses while busy, then reports a repeated failure with current advice and focus", async () => {
    const root = host();
    const attempt = deferred<StartupAttempt>();
    const retry = vi.fn(() => attempt.promise);
    renderStartupRecovery(root, new Error("first"), retry);
    const main = root.querySelector("main")!;
    const button = root.querySelector("button")!;
    const status = root.querySelector("[role=status]")!;

    button.click();
    button.click();
    expect(retry).toHaveBeenCalledTimes(1);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(main.getAttribute("aria-busy")).toBe("true");
    expect(status.textContent).toBe("Opening local projects…");

    attempt.resolve({ failed: true, error: new ProjectRepositoryError("blocked", "Close other InfiniDrip tabs, then retry opening project storage.") });
    await vi.waitFor(() => expect(button.hasAttribute("aria-disabled")).toBe(false));
    expect(main.hasAttribute("aria-busy")).toBe(false);
    expect(status.textContent).toBe("Retry didn't open local projects.");
    expect(status.classList.contains("startup-recovery-status-failed")).toBe(true);
    expect(root.querySelector(".startup-recovery-lead")!.textContent).toContain("Close the other InfiniDrip tabs or windows");
    expect(root.querySelector("pre")!.textContent).toBe("ProjectRepositoryError (blocked)\nClose other InfiniDrip tabs, then retry opening project storage.");
    expect(document.activeElement).toBe(button);

    const second = deferred<StartupAttempt>();
    retry.mockReturnValueOnce(second.promise);
    button.click();
    expect(retry).toHaveBeenCalledTimes(2);
    expect(status.classList.contains("startup-recovery-status-failed")).toBe(false);
    expect(status.textContent).toBe("Opening local projects…");
    second.resolve({ failed: true, error: "again" });
    await vi.waitFor(() => expect(status.textContent).toBe("Retry didn't open local projects."));
    expect(root.querySelector(".startup-recovery-lead")!.textContent).toBe(DEFAULT_COPY);
  });

  it("leaves the screen to the mounted app after a successful Retry", async () => {
    const root = host();
    const retry = vi.fn(async (): Promise<StartupAttempt> => {
      root.innerHTML = `<div id="infini-shell"></div>`;
      return { failed: false };
    });
    renderStartupRecovery(root, new Error("first"), retry);
    root.querySelector("button")!.click();
    await vi.waitFor(() => expect(retry).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(root.querySelector(".startup-recovery")).toBeNull();
    expect(root.querySelector("#infini-shell")).not.toBeNull();
  });
});

describe("startWithRecovery", () => {
  it("clears the host, mounts once and never releases a successfully mounted resource", async () => {
    const root = host();
    root.innerHTML = "<p>stale</p>";
    const resource = { id: "workflow" };
    const mount = vi.fn((value: typeof resource) => { root.dataset.mounted = value.id; });
    const release = vi.fn();
    await startWithRecovery(root, { open: async () => resource, mount, release });
    expect(mount).toHaveBeenCalledTimes(1);
    expect(mount).toHaveBeenCalledWith(resource);
    expect(root.querySelector("p")).toBeNull();
    expect(root.dataset.mounted).toBe("workflow");
    expect(release).not.toHaveBeenCalled();
  });

  it("releases a resource whose mount failed and restores the recovery screen after a failed Retry mount", async () => {
    const root = host();
    const resource = { id: "workflow" };
    const mount = vi.fn((_value: typeof resource) => {
      root.innerHTML = "<div>half mounted</div>";
      throw new Error("mount failed");
    });
    const release = vi.fn();
    const open = vi.fn(async () => resource);
    await startWithRecovery(root, { open, mount, release });
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(resource);
    expect(root.textContent).not.toContain("half mounted");
    const button = root.querySelector("button")!;

    button.click();
    await vi.waitFor(() => expect(release).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(root.querySelector(".startup-recovery")).not.toBeNull());
    expect(root.children).toHaveLength(1);
    expect(root.textContent).not.toContain("half mounted");
    expect(document.activeElement).toBe(button);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("does not mount or release when opening rejects", async () => {
    const root = host();
    const mount = vi.fn();
    const release = vi.fn();
    await startWithRecovery(root, { open: () => Promise.reject(new ProjectRepositoryError("quota-exceeded", "full")), mount, release });
    expect(mount).not.toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();
    expect(root.querySelector(".startup-recovery-lead")!.textContent)
      .toBe("This device is out of space for project storage. Free some space, then retry.");
  });
});
