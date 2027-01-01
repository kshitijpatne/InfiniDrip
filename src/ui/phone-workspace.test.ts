// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountPhoneWorkspace, PHONE_WORKSPACE_ROOT_CLASS, type PhoneWorkspaceDependencies } from "./phone-workspace";
import type { LoadedProject } from "./project-repository";
import type { FrozenOutputManifestRecord, RevisionManifestArtifact, StyleRevisionRecord } from "./style-revisions";

const STYLE = "11111111-1111-4111-8111-111111111111";
const OTHER_STYLE = "22222222-2222-4222-8222-222222222222";
const REV_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const REV_2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const digest = (seed: string) => seed.repeat(64).slice(0, 64);

function artifact(artifactId: string, displayName: string, mediaType: string, content: string, stored = true): RevisionManifestArtifact & { stored: boolean } {
  const bytes = new Blob([content], { type: mediaType });
  return { artifactId, path: `outputs/${displayName}`, displayName, mediaType, byteLength: bytes.size, sha256: digest(artifactId.length.toString(16)), bytes, stored };
}

function manifest(manifestId: string, styleId: string, revisionId: string, capturedAt: string, files: ReturnType<typeof artifact>[]): FrozenOutputManifestRecord {
  return {
    schemaVersion: 1,
    manifestId,
    styleId,
    revisionId,
    capturedAt,
    canonicalization: "RFC8785",
    digestAlgorithm: "SHA-256",
    packetDigest: digest("c"),
    payload: {
      schemaVersion: 1, styleId, revisionId, revisionContentDigest: digest("d"), audience: "local-user", purpose: "digital-review-and-export",
      selectedSizes: [{ sizeId: "m", label: "M" }], selectedColorwayIds: [], ruleVersions: { designRecord: "savefile-v6", fieldHistory: "field-observations-v1", draftAndGrade: "recipe-rules-v1", outputDependencyMap: "artifact-dependencies-v1" },
      exporterVersion: "infinidrip-exporters-v1", approvalRefs: [], unresolved: [],
      artifacts: files.map(({ bytes: _bytes, stored: _stored, ...listed }) => listed),
    },
    // A backup can list a file whose bytes it did not carry.
    artifacts: files.filter((file) => file.stored).map(({ stored: _stored, ...file }) => file),
  };
}

function revision(revisionId: string, styleId: string, revisionNumber: number): StyleRevisionRecord {
  // The design payload is not read by the phone adapter; identity fields are exact.
  return { schemaVersion: 1, revisionId, styleId, revisionNumber, parentRevisionId: null, createdAt: "2026-10-01T10:00:00.000Z", canonicalization: "RFC8785", digestAlgorithm: "SHA-256", revisionContentDigest: digest("e"), payload: {} as StyleRevisionRecord["payload"] };
}

const svg = artifact("selected-size-svg", "Relaxed tee M.svg", "image/svg+xml", "<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");
const pdf = artifact("whole-run-tech-pack-pdf", "Relaxed tee tech pack.pdf", "application/pdf", "%PDF-1.7");
const dxfMissing = artifact("selected-size-dxf", "Relaxed tee M.dxf", "image/vnd.dxf", "0\nSECTION", false);
const oldPng = artifact("print-png", "Relaxed tee print.png", "image/png", "PNGDATA");
const otherSvg = artifact("selected-size-svg", "Other style.svg", "image/svg+xml", "<svg/>");

const headManifest = manifest("m-head", STYLE, REV_2, "2026-10-20T09:15:00.000Z", [pdf, svg, dxfMissing]);
const oldManifest = manifest("m-old", STYLE, REV_1, "2026-10-21T08:00:00.000Z", [oldPng]);
const otherManifest = manifest("m-other", OTHER_STYLE, REV_1, "2026-10-22T08:00:00.000Z", [otherSvg]);

function snapshot(overrides: { head?: string | null; manifests?: readonly FrozenOutputManifestRecord[]; styleId?: string; styleName?: string } = {}): LoadedProject {
  const styleId = overrides.styleId ?? STYLE;
  const style = { id: styleId, name: overrides.styleName ?? "Relaxed tee", revisionHeadId: overrides.head === undefined ? REV_2 : overrides.head };
  return {
    project: { name: "Tee study 01" },
    styles: [style],
    activeStyle: style,
    // An unsaved desktop draft with a different name must never reach the phone.
    activeRecovery: { schemaVersion: 2, styleId, payload: { name: "UNSAVED DRAFT" } },
    fieldObservations: [],
    styleRevisions: [revision(REV_1, STYLE, 1), revision(REV_2, STYLE, 2), revision(REV_1.replace("1", "9"), OTHER_STYLE, 7)],
    exportManifests: overrides.manifests ?? [oldManifest, otherManifest, headManifest],
  } as unknown as LoadedProject;
}

let current: LoadedProject;
let busy: boolean;
let status: string;

beforeEach(() => {
  current = snapshot();
  busy = false;
  status = "";
  let counter = 0;
  // jsdom has no object URLs; these stand in for the browser's blob registry.
  URL.createObjectURL = vi.fn(() => `blob:test/${++counter}`);
  URL.revokeObjectURL = vi.fn();
});

const handles: Array<{ dispose(): void }> = [];

afterEach(() => {
  handles.splice(0).forEach((handle) => handle.dispose());
  document.body.innerHTML = "";
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function realRead(manifestId: string, artifactId: string) {
  const record = current.exportManifests.find((candidate) => candidate.manifestId === manifestId)!;
  return Promise.resolve({ manifest: record, artifact: record.artifacts.find((candidate) => candidate.artifactId === artifactId)! });
}

function setup(readArtifact: PhoneWorkspaceDependencies["readArtifact"] = vi.fn(realRead)) {
  const appRoot = document.createElement("div");
  const shell = document.createElement("main");
  shell.id = "infini-shell";
  shell.innerHTML = "<button id=desktop-action>Draft</button>";
  appRoot.append(shell);
  document.body.append(appRoot);
  const onImport = vi.fn();
  const onDownload = vi.fn();
  const handle = mountPhoneWorkspace(appRoot, { getSnapshot: () => current, readArtifact, onImport, onDownload, getBusy: () => busy, getStatus: () => status });
  handles.push(handle);
  const host = appRoot.querySelector<HTMLElement>(".phone-workspace")!;
  const q = <E extends Element = HTMLElement>(selector: string) => host.querySelector<E>(selector)!;
  const all = (selector: string) => Array.from(host.querySelectorAll<HTMLElement>(selector));
  const download = (filename: string) => all(".phone-review__download").find((button) => button.textContent!.includes(filename)) as HTMLButtonElement;
  return { appRoot, shell, host, handle, readArtifact, onImport, onDownload, q, all, download };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("phone workspace saved model", () => {
  it.each([
    "Unsaved changes. Save the technical specification to keep them.",
  ])("keeps unsaved technical edits actionable on the read-only phone: %s", (desktopStatus) => {
    status = desktopStatus;
    const { q } = setup();

    expect(q(".phone-review__status").textContent)
      .toBe("Unsaved edits on desktop. Save the tech pack there to keep them.");
    expect(q(".phone-review__status").textContent).not.toMatch(/T01|revision|immutable/i);
  });

  it.each([
    "Construction details need attention: Enter an operation name (up to 512 characters).",
    "Measurement definition needs attention: Enter a measurement name.",
    "User-entered values require actor, time and capture/selection method.",
    "Cover and materials needs attention: Material 1, Composition. Field capture time must be a canonical UTC timestamp.",
  ])("keeps desktop authoring corrections out of the read-only phone header: %s", (desktopStatus) => {
    status = desktopStatus;
    const { q } = setup();

    expect(q(".phone-review__status").textContent).toBe("Technical edits need attention on desktop.");
    expect(q(".phone-review__status").textContent).not.toContain("need attention:");
  });

  it("shows only the saved head of the active style with its own files, older captures and missing bytes", async () => {
    const { q, all, appRoot, shell, host } = setup();
    expect(appRoot.classList.contains(PHONE_WORKSPACE_ROOT_CLASS)).toBe(true);
    expect(Array.from(appRoot.children)).toEqual([shell, host]);
    expect(q("h2").textContent).toBe("Tee study 01");
    expect(q(".phone-review__subtitle").textContent).toBe("Relaxed tee · Revision 2");
    expect(host.textContent).not.toContain("UNSAVED DRAFT");
    expect(host.textContent).not.toContain("Other style.svg");

    expect(all(".phone-review__file-name").map((node) => node.textContent))
      .toEqual(["Relaxed tee tech pack.pdf", "Relaxed tee M.svg", "Relaxed tee M.dxf", "Relaxed tee print.png"]);
    expect(all(".phone-review__file-meta").map((node) => node.textContent)).toEqual([
      "PDF · 8 B · Revision 2, current revision, captured 2026-10-20 09:15 UTC",
      `SVG image · ${svg.byteLength} B · Revision 2, current revision, captured 2026-10-20 09:15 UTC`,
      "DXF · 9 B · Revision 2, current revision, captured 2026-10-20 09:15 UTC",
      "PNG image · 7 B · Revision 1, older capture, captured 2026-10-21 08:00 UTC",
    ]);
    expect(all(".phone-review__download").map((button) => button.textContent))
      .toEqual(["Download Relaxed tee tech pack.pdf", "Download Relaxed tee M.svg", "Download Relaxed tee print.png"]);
    expect(q(".phone-review__missing-reason").textContent).toBe("The saved file is listed, but its bytes are not in this backup.");

    await flush();
    const image = q<HTMLImageElement>(".phone-review__preview img");
    expect(image.alt).toBe("Saved design preview: Relaxed tee M.svg, Revision 2, current revision, captured 2026-10-20 09:15 UTC");
    expect(image.getAttribute("src")).toBe("blob:test/1");
    expect(q(".phone-review__preview").querySelector("script, svg")).toBeNull();
    expect(q(".phone-review__preview-status").textContent).toContain("Showing saved Relaxed tee M.svg");
  });

  it("enlarges the verified image without changing its bytes and makes a disposed zoom action inert", async () => {
    const { q, handle, readArtifact } = setup();
    await flush();
    const image = q<HTMLImageElement>(".phone-review__preview img");
    const zoom = q<HTMLButtonElement>(".phone-workspace__preview-zoom");
    const original = image.src;
    zoom.click();
    expect(image.style.inlineSize).toBe("200%");
    expect(zoom.textContent).toBe("Fit saved preview");
    expect(zoom.getAttribute("aria-pressed")).toBe("true");
    expect(image.src).toBe(original);
    expect(readArtifact).toHaveBeenCalledOnce();
    zoom.click();
    expect(image.style.inlineSize).toBe("100%");
    handle.dispose();
    zoom.click();
    expect(image.style.inlineSize).toBe("100%");
  });

  it.each([
    ["no head yet", { head: null }, "Not yet saved to history", "Unlisted revision"],
    ["head row absent", { head: "ffffffff-ffff-4fff-8fff-ffffffffffff" }, "Saved revision not in this backup", "Revision 1, older capture"],
  ])("labels revisions from actual identity when %s", (_name, overrides, headLabel, fileLabel) => {
    current = snapshot({ ...overrides, manifests: [manifest("m-x", STYLE, overrides.head === null ? "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" : REV_1, "2026-10-21T08:00:00.000Z", [pdf])] });
    const { q } = setup();
    expect(q(".phone-review__subtitle").textContent).toBe(`Relaxed tee · ${headLabel}`);
    expect(q(".phone-review__file-meta").textContent).toContain(fileLabel);
  });

  it("explains a missing preview and an empty file set without generating anything", () => {
    current = snapshot({ manifests: [manifest("m-pdf", STYLE, REV_2, "2026-10-20T09:15:00.000Z", [pdf, { ...artifact("x", "notes.bin", "application/x-custom", "1234") }])] });
    const { q, all, readArtifact, handle } = setup();
    expect(readArtifact).not.toHaveBeenCalled();
    expect(q(".phone-review__preview").childElementCount).toBe(0);
    expect(q(".phone-review__preview-status").textContent).toBe("A preview image was not included with this saved design. Saved files are listed under Files.");
    expect(all(".phone-review__file-meta")[1].textContent).toMatch(/^application\/x-custom · 4 B/);

    current = snapshot({ manifests: [] });
    handle.refresh();
    expect(q(".phone-review__files-summary").textContent).toContain("lists no saved files");
    expect(all(".phone-review__download")).toEqual([]);
  });

  it("says a refused backup where it happened and not on the other tabs", () => {
    const { handle, q, all, onImport } = setup();
    const refused = "This file is not a usable InfiniDrip backup. Nothing was changed.";
    status = refused;
    handle.refresh();
    expect(q(".phone-review__status").textContent).toBe(refused);

    all("[role=tab]")[1].click();
    expect(q(".phone-review__status").textContent).toBe("");
    all("[role=tab]")[0].click();
    expect(q(".phone-review__status").textContent).toBe("");

    // Choosing a file again is a new operation; its answer shows in full, even in the same words.
    q<HTMLButtonElement>(".phone-review__import").click();
    expect(onImport).toHaveBeenCalledTimes(1);
    handle.refresh();
    expect(q(".phone-review__status").textContent).toBe(refused);
  });

  it("keeps the line shown when the phone review opened on every tab", () => {
    status = "Unsaved changes. Save the technical specification to keep them.";
    const { q, all } = setup();
    all("[role=tab]")[1].click();
    expect(q(".phone-review__status").textContent).toContain("Unsaved edits on desktop");
  });

  it("formats KB and MB sizes from the recorded byte length", () => {
    const big = { ...pdf, byteLength: 1536 };
    const huge = { ...pdf, artifactId: "huge", byteLength: 3 * 1024 * 1024 };
    current = snapshot({ manifests: [manifest("m-size", STYLE, REV_2, "2026-10-20T09:15:00.000Z", [big, huge])] });
    const { all } = setup();
    expect(all(".phone-review__file-meta").map((node) => node.textContent!.split(" · ")[1])).toEqual(["1.5 KB", "3.0 MB"]);
    // Recorded length differs from the stored bytes, so neither is offered.
    expect(all(".phone-review__download")).toEqual([]);
  });
});

describe("phone workspace actions", () => {
  it("dispatches exact manifest/artifact pairs and refuses unknown, stale, busy and disposed actions", async () => {
    const odd = artifact("a\",\"b", "Odd.pdf", "application/pdf", "%PDF");
    current = snapshot({ manifests: [headManifest, manifest("m\",\"x", STYLE, REV_2, "2026-10-19T09:15:00.000Z", [odd])] });
    const { download, onDownload, onImport, q, handle } = setup();
    download("Odd.pdf").click();
    download("Relaxed tee M.svg").click();
    expect(onDownload.mock.calls).toEqual([["m\",\"x", "a\",\"b"], ["m-head", "selected-size-svg"]]);

    const forged = download("Odd.pdf");
    forged.dataset.fileId = JSON.stringify(["m-head", "selected-size-dxf"]);
    forged.click();
    forged.dataset.fileId = "m-head,selected-size-svg";
    forged.click();
    // The parent changed style without a refresh: the shown target is stale.
    const stale = download("Relaxed tee M.svg");
    current = snapshot({ styleId: OTHER_STYLE, manifests: [otherManifest] });
    stale.click();
    expect(onDownload).toHaveBeenCalledTimes(2);

    current = snapshot();
    handle.refresh();
    q<HTMLButtonElement>(".phone-review__import").click();
    expect(onImport).toHaveBeenCalledTimes(1);

    busy = true;
    status = "Importing project backup…";
    handle.refresh();
    expect(q(".phone-review").getAttribute("aria-busy")).toBe("true");
    expect(q("[role=status]").textContent).toBe("Importing project backup…");
    const importButton = q<HTMLButtonElement>(".phone-review__import");
    expect(importButton.disabled).toBe(true);
    // The parent reports busy before this view refreshes: live state still blocks.
    busy = false;
    handle.refresh();
    busy = true;
    importButton.click();
    download("Relaxed tee M.svg").click();
    expect(onImport).toHaveBeenCalledTimes(1);
    expect(onDownload).toHaveBeenCalledTimes(2);

    busy = false;
    status = "";
    handle.refresh();
    const kept = download("Relaxed tee M.svg");
    handle.dispose();
    kept.click();
    importButton.click();
    expect(onImport).toHaveBeenCalledTimes(1);
    expect(onDownload).toHaveBeenCalledTimes(2);
    handle.refresh();
    handle.dispose();
    await flush();
  });
});

describe("phone workspace preview lifecycle", () => {
  it("reuses the checked preview across refreshes and rechecks only when the saved source changes", async () => {
    const { handle, readArtifact, q, all } = setup();
    await flush();
    const image = q(".phone-review__preview img");
    all("[role=tab]")[1].click();
    for (let index = 0; index < 3; index += 1) { status = `Saved ${index}`; handle.refresh(); }
    expect(readArtifact).toHaveBeenCalledTimes(1);
    expect(q(".phone-review__preview img")).toBe(image);
    expect(all("[role=tab]")[1].getAttribute("aria-selected")).toBe("true");

    current = snapshot({ head: REV_1, manifests: [oldManifest] });
    handle.refresh();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test/1");
    expect(q(".phone-review__preview-status").textContent).toBe("Checking the saved preview image…");
    await flush();
    expect(readArtifact).toHaveBeenLastCalledWith("m-old", "print-png");
    expect(q<HTMLImageElement>(".phone-review__preview img").alt).toContain("Relaxed tee print.png, Revision 1, current revision");

    handle.dispose();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test/2");
  });

  it.each([
    ["the callback rejects", () => Promise.reject(new Error("integrity"))],
    ["a different artifact returns", () => realRead("m-head", "whole-run-tech-pack-pdf")],
  ])("keeps an explicit failure and no preview when %s, through later refreshes", async (_name, read) => {
    const { handle, q } = setup(vi.fn(read));
    await flush();
    expect(q(".phone-review__preview").childElementCount).toBe(0);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(q(".phone-review__preview-status").textContent).toBe("The saved preview image could not be verified, so it is not shown.");
    handle.refresh();
    expect(q("[role=alert]").textContent).toBe("The saved preview image failed its check. Your saved project is unchanged and Files remain available.");
    expect(q(".phone-review__download")).not.toBeNull();
  });

  it("clears a preview whose image cannot be decoded, but ignores errors from replaced images", async () => {
    const { handle, q } = setup();
    await flush();
    const first = q<HTMLImageElement>(".phone-review__preview img");
    current = snapshot({ head: REV_1, manifests: [oldManifest] });
    handle.refresh();
    await flush();
    first.dispatchEvent(new Event("error"));
    const second = q<HTMLImageElement>(".phone-review__preview img");
    expect(second).not.toBe(first);

    second.dispatchEvent(new Event("error"));
    expect(q(".phone-review__preview").childElementCount).toBe(0);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test/2");
    expect(q("[role=alert]").textContent).toContain("failed its check");
  });

  it("drops stale and post-disposal results and leaves the desktop shell untouched", async () => {
    const headResult = await realRead("m-head", "selected-size-svg");
    const pending = [deferred<typeof headResult>(), deferred<typeof headResult>()];
    let calls = 0;
    const { handle, q, appRoot, shell } = setup(vi.fn(() => pending[calls++].promise));
    current = snapshot({ head: REV_1, manifests: [oldManifest] });
    handle.refresh();
    pending[0].resolve(headResult);
    await flush();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(q(".phone-review__preview-status").textContent).toBe("Checking the saved preview image…");

    handle.dispose();
    pending[1].reject(new Error("late failure"));
    await flush();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(Array.from(appRoot.children)).toEqual([shell]);
    expect(appRoot.classList.contains(PHONE_WORKSPACE_ROOT_CLASS)).toBe(false);
    expect(shell.querySelector("#desktop-action")!.textContent).toBe("Draft");
  });

  it("rejects a result when the live active style changed while checking", async () => {
    const pending = deferred<Awaited<ReturnType<typeof realRead>>>();
    const { q } = setup(vi.fn(() => pending.promise));
    const result = await realRead("m-head", "selected-size-svg");
    current = snapshot({ styleId: OTHER_STYLE, manifests: [] });
    pending.resolve(result);
    await flush();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(q("[role=alert]").textContent).toContain("failed its check");
  });
});

it("exposes the optional notes panel without changing file controls", () => {
  const root = document.createElement("div"), notes = document.createElement("div");
  document.body.append(root);
  const handle = mountPhoneWorkspace(root, { getSnapshot: () => current, readArtifact: realRead,
    onImport: vi.fn(), onDownload: vi.fn(), getBusy: () => false, getStatus: () => "", notesHost: notes });
  handles.push(handle);
  expect(handle.notesPanel?.contains(notes)).toBe(true);
  expect([...root.querySelectorAll('[role="tab"]')].map(tab => tab.textContent)).toEqual(["Review", "Notes", "Files"]);
  expect(root.querySelectorAll(".phone-review__download").length).toBeGreaterThan(0);
});
