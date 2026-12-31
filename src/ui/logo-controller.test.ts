// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

import { STANDARD_M, draftTshirt } from "../drafting";
import type { ArtworkAssetStore, StoredArtworkAsset } from "../surface/artwork-store";
import type { ArtworkPlacement } from "../surface/placement";
import { checkPlacement, teePrintArea } from "../surface/print-area";
import type { SurfaceBook } from "../surface/store";
import { writeRecord, type InkBox, type LogoPlacement } from "../surface/tee-logo";
import { v8TeeFrontFrame } from "../surface/tee-v8-frame";
import { UnusableArtwork, type MeasuredArtwork } from "../surface/visible-mark";
import { LogoController, type LogoHost } from "./logo-controller";

const BODY = {
  chest: STANDARD_M.chest, ease: STANDARD_M.ease, shoulderWidth: STANDARD_M.shoulderWidth,
  length: STANDARD_M.length, armholeDepth: STANDARD_M.armholeDepth,
};
const FRAME = v8TeeFrontFrame(BODY);
const FRONT = draftTshirt(STANDARD_M).roles.front!;
const SMALL = draftTshirt({ ...STANDARD_M, chest: 70, shoulderWidth: 34, length: 56, armholeDepth: 18 }).roles.front!;
const INK: InkBox = { x: 0, y: 0, w: 400, h: 200, unitsW: 400, unitsH: 200, method: "test" };
const ASSET_ID = `local-${"a".repeat(32)}-svg`;
const KEY = "tee/Classic tee";
const BYTES = "<svg>logo bytes</svg>";

const place = (widthCm: number, acrossCm: number, downCm: number, rotationDeg = 0): LogoPlacement =>
  ({ widthCm, heightCm: widthCm / 2, acrossCm, downCm, rotationDeg, ink: INK });
const base: ArtworkPlacement = {
  id: "logo-1", kind: "print", pieceRole: "front", widthCm: 18, heightCm: 9,
  transform: { dx: -14, dy: -20, scale: 1, rotationDeg: 0 }, zOrder: 3, sourceName: "mark.svg", assetId: ASSET_ID,
};
const logo = (id: string, placement: LogoPlacement, extra: Partial<ArtworkPlacement> = {}): ArtworkPlacement =>
  ({ ...writeRecord({ ...base, id }, placement, FRAME), ...extra });
const book = (...placements: object[]): SurfaceBook => ({ [KEY]: { styleName: "Classic tee", placements: placements as ArtworkPlacement[] } });

const stored = (): StoredArtworkAsset => ({
  assetId: ASSET_ID, name: "stored.svg", mimeType: "image/svg+xml", blob: new Blob([BYTES], { type: "image/svg+xml" }),
});
const store = (found: StoredArtworkAsset | null): ArtworkAssetStore =>
  ({ put: async () => undefined, get: async () => found, remove: async () => undefined });

const roots: HTMLElement[] = [];
const controllers: LogoController[] = [];
function setup(surface: SurfaceBook, over: Partial<LogoHost> = {}, assets: ArtworkAssetStore = store(stored())) {
  const root = document.createElement("div");
  document.body.append(root);
  roots.push(root);
  const host: LogoHost = {
    root, assetStore: assets,
    inspect: async () => { throw new Error("not used"); },
    measure: async (blob): Promise<MeasuredArtwork> => ({ drawable: blob, vector: true, warnings: [], ink: INK }),
    readPixels: async (_blob, width = 1, height = 1) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    isTee: () => true, key: () => KEY, projectStyleId: () => null, styleName: () => "Classic tee",
    book: () => surface, setBook: vi.fn(), body: () => BODY, bodyValid: () => true,
    sampleFront: () => FRONT, outputFront: () => ({ label: "M", front: FRONT }),
    sizeFronts: () => [{ label: "M", front: FRONT }],
    liveFrame: () => FRAME, catalogAsset: () => null,
    commit: vi.fn(), revealDrawing: vi.fn(), endGesture: vi.fn(), redraw: vi.fn(),
    ...over,
  };
  const controller = new LogoController(host);
  controllers.push(controller);
  return { controller, host };
}

afterEach(() => {
  controllers.splice(0).forEach((controller) => controller.dispose());
  roots.splice(0).forEach((root) => root.remove());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("why the placement reference cannot be made", () => {
  it("says what is missing, in the order a person would fix it", async () => {
    expect(setup(book()).controller.referenceProblem()).toBe("Add a logo to make this file.");
    const noImage = logo("logo-1", place(10, 0, 8));
    delete (noImage as { assetId?: string }).assetId;
    expect(setup(book(noImage)).controller.referenceProblem()).toBe("Choose the image for this logo.");

    const loading = setup(book(logo("logo-1", place(10, 0, 8))));
    expect(loading.controller.referenceProblem()).toBe("The image is still being checked.");
    await loading.controller.imagesReady();
    expect(loading.controller.referenceProblem()).toBeNull();
    expect(loading.controller.referenceProblem(null)).toBe("Fix the pattern first.");

    const missing = setup(book(logo("logo-1", place(10, 0, 8))), {}, store(null));
    missing.controller.logos();
    await missing.controller.imagesReady();
    expect(missing.controller.referenceProblem()).toBe("Image missing: choose it again.");

    const unusable = setup(book(logo("logo-1", place(10, 0, 8))), {
      measure: async () => { throw new UnusableArtwork("No visible mark: every pixel is transparent."); },
    });
    unusable.controller.logos();
    await unusable.controller.imagesReady();
    expect(unusable.controller.referenceProblem()).toBe("No visible mark: every pixel is transparent.");

    const tooClose = setup(book(logo("logo-1", place(10, 0, 0.2))));
    tooClose.controller.logos();
    await tooClose.controller.imagesReady();
    expect(tooClose.controller.referenceProblem()).toMatch(/^Too close to the neckband/);
  });

  it("reads a bundled image from its address and treats a failed fetch as a missing image", async () => {
    const bundled = { url: "/library/mark.svg", name: "Library mark", mimeType: "image/svg+xml" };
    const fetched = vi.fn(async () => new Response(BYTES, { status: 200 }));
    vi.stubGlobal("fetch", fetched);
    const ok = setup(book(logo("logo-1", place(10, 0, 8))), { catalogAsset: () => bundled });
    ok.controller.logos();
    await ok.controller.imagesReady();
    expect(fetched).toHaveBeenCalledWith("/library/mark.svg");
    expect(ok.controller.referenceProblem()).toBeNull();
    expect(ok.controller.original()).toMatchObject({ name: "Library mark" });

    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    const gone = setup(book(logo("logo-1", place(10, 0, 8))), { catalogAsset: () => bundled });
    gone.controller.logos();
    await gone.controller.imagesReady();
    expect(gone.controller.referenceProblem()).toBe("Image missing: choose it again.");
    expect(gone.controller.original()).toBeNull();
  });
});

describe("what the checks and the Tech Pack say about a logo", () => {
  it("raises a check note only for a logo that cannot be printed where it sits", async () => {
    const fine = setup(book(logo("logo-1", place(10, 0, 8))));
    expect(fine.controller.guidance()).toEqual([]);
    const crowded = setup(book(logo("logo-1", place(10, 0, 0.2)), logo("logo-2", place(10, 0, 8))));
    const notes = crowded.controller.guidance();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ level: "warn", field: "surface-0-scale" });
    expect(notes[0]!.text).toMatch(/^Logo 1: Too close to the neckband/);
    expect(setup(book(logo("logo-1", place(10, 0, 0.2)))).controller.guidance()[0]!.text).toMatch(/^Logo: Too close to the neckband/);
    const named = setup(book(logo("front-badge", place(10, 0, 0.2)))).controller.guidance();
    expect(named[0]!.text).toMatch(/^Artwork "front-badge": Too close to the neckband/);
    await crowded.controller.imagesReady();
  });

  it("states the maker's numbers, and says when the image or a size is not usable", async () => {
    const level = logo("logo-1", place(12, 3, 8));
    const ready = setup(book(level));
    expect(() => ready.controller.artworkText(level)).toThrow("The logo image is still being checked. Try again.");
    await ready.controller.imagesReady();
    const text = ready.controller.artworkText(level)!;
    expect(text).toContain("Printed size (visible mark) 12.0 x 6.0 cm.");
    expect(text).toContain("Down 8.0 cm from the neck seam at centre front to the top of the mark.");
    expect(text).toContain("3.0 cm toward the wearer's left");
    expect(text).toContain("File: mark.svg.");
    expect(text).not.toContain("Image not available");
    expect(text).not.toContain("Rotated");
    expect(text).not.toContain("DOES NOT FIT");

    const other = { ...level, kind: "patch" as const, pieceRole: "sleeve" };
    expect(ready.controller.artworkText(other)).toBeNull();
    expect(setup(book(level), { isTee: () => false }).controller.artworkText(level)).toBeNull();
    const imageless = logo("logo-1", place(12, 3, 8));
    delete (imageless as { assetId?: string }).assetId;
    expect(ready.controller.artworkText(imageless)).toBeNull();

    const tilted = logo("logo-1", place(12, 3, 8, 30));
    const old = setup(book(tilted), {}, store(null));
    old.controller.logos();
    await old.controller.imagesReady();
    const oldText = old.controller.artworkText(tilted)!;
    expect(oldText).toContain("Rotated 30 degrees.");
    expect(oldText).toContain("Image not available: size is the whole file.");

    const wide = place(34, 0, 6);
    expect(checkPlacement(teePrintArea(FRONT), wide).ok).toBe(true);
    expect(checkPlacement(teePrintArea(SMALL), wide).ok).toBe(false);
    const big = logo("logo-1", wide);
    const sizes = setup(book(big), { sizeFronts: () => [{ label: "S", front: SMALL }, { label: "M", front: FRONT }] });
    await sizes.controller.imagesReady();
    sizes.controller.logos();
    await sizes.controller.imagesReady();
    expect(sizes.controller.artworkText(big)).toContain("DOES NOT FIT size S.");
  });
});

describe("the placement reference", () => {
  const sha = createHash("sha256").update(BYTES).digest("hex");

  it("draws a vector for 300 dpi at print size and never enlarges a raster, with the original file's digest", async () => {
    const requests: [number | undefined, number | undefined][] = [];
    const readPixels: LogoHost["readPixels"] = async (_blob, width, height) => {
      requests.push([width, height]);
      return { width: width ?? 1, height: height ?? 1, data: new Uint8ClampedArray((width ?? 1) * (height ?? 1) * 4) };
    };
    for (const [vector, expected] of [[true, [1772, 886]], [false, [400, 200]]] as const) {
      requests.length = 0;
      const { controller } = setup(book(logo("logo-1", place(15, 0, 8))), {
        readPixels,
        measure: async (blob) => ({ drawable: blob, vector, warnings: [], ink: INK }),
      });
      controller.logos();
      await controller.imagesReady();
      const reference = await controller.reference("Classic tee", "Chest 100 cm");
      expect(requests).toEqual([expected]);
      expect(reference).toMatchObject({ garment: "Classic tee", sizeLabel: "M", measurements: "Chest 100 cm", notPlaced: [], sizeNotes: [] });
      expect(reference.logos).toHaveLength(1);
      expect(reference.logos[0]).toMatchObject({ vector, sha256: sha, fileName: "stored.svg" });
      expect(reference.logos[0]!.image).toMatchObject({ width: expected[0], height: expected[1] });
    }
  });

  it("lists records it did not place and the sizes where the logo does not fit, and refuses when the logo is not ready", async () => {
    const sleeve = { ...base, id: "badge", kind: "patch" as const, pieceRole: "sleeve", assetId: undefined };
    const wide = logo("logo-1", place(34, 0, 6));
    const { controller } = setup(book(wide, sleeve), {
      sizeFronts: () => [{ label: "S", front: SMALL }, { label: "M", front: FRONT }, { label: "S", front: SMALL }],
    });
    await expect(controller.reference("Classic tee", "")).rejects.toThrow("The image is still being checked.");
    controller.logos();
    await controller.imagesReady();
    const reference = await controller.reference("Classic tee", "");
    expect(reference.notPlaced).toEqual(["badge (sleeve)"]);
    expect(reference.sizeNotes).toEqual(["Does not fit size S."]);
    expect(reference.outline.length).toBeGreaterThan(100);
  });

  it("reads the original's bytes through FileReader where Blob has no arrayBuffer, and reports a failed read", async () => {
    const { controller } = setup(book(logo("logo-1", place(10, 0, 8))));
    controller.logos();
    await controller.imagesReady();
    const read = vi.spyOn(FileReader.prototype, "readAsArrayBuffer").mockImplementation(function (this: FileReader) {
      this.dispatchEvent(new Event("error"));
    });
    await expect(controller.reference("Classic tee", "")).rejects.toThrow("Could not read the image.");
    read.mockRestore();
    expect((await controller.reference("Classic tee", "")).logos[0]!.sha256).toBe(sha);
  });
});

describe("keeping each logo's size and position when the Tee's measurements change", () => {
  it("rewrites the saved records against the new body, once, and only for a valid body", () => {
    const record = logo("logo-1", place(12, 3, 8));
    const surface = book(record);
    let chest = BODY.chest;
    const { controller, host } = setup(surface, {
      body: () => ({ ...BODY, chest }), liveFrame: () => v8TeeFrontFrame({ ...BODY, chest }),
    });
    controller.prime();
    controller.settle();
    expect(host.setBook).not.toHaveBeenCalled();

    chest = BODY.chest + 10;
    controller.settle();
    expect(host.setBook).toHaveBeenCalledTimes(1);
    const next = vi.mocked(host.setBook).mock.calls[0]![0][KEY]!.placements[0] as ArtworkPlacement;
    expect(next.id).toBe("logo-1");
    expect(next).not.toEqual(record);

    const invalid = setup(surface, { body: () => ({ ...BODY, chest: BODY.chest + 10 }), bodyValid: () => false });
    invalid.controller.prime();
    invalid.controller.settle();
    expect(invalid.host.setBook).not.toHaveBeenCalled();
    const noFrame = setup(surface, { liveFrame: () => null });
    noFrame.controller.prime();
    noFrame.controller.settle();
    expect(noFrame.host.setBook).not.toHaveBeenCalled();
  });
});

/** A controller on a live, mutable book, with the panel rendered into the document. */
function live(initial: SurfaceBook, over: Partial<LogoHost> = {}, assets: ArtworkAssetStore = store(stored())) {
  let surface = initial;
  const state = { key: KEY, styleId: "style-1" as string | null, frame: FRAME as typeof FRAME | null };
  const inspected = vi.fn(async (file: File): Promise<Awaited<ReturnType<LogoHost["inspect"]>>> => ({
    name: file.name, mimeType: "image/svg+xml", blob: file as Blob, widthPx: 200, heightPx: 100,
  }));
  const made = setup(surface, {
    book: () => surface, setBook: vi.fn((next: SurfaceBook) => { surface = next; }),
    key: () => state.key, projectStyleId: () => state.styleId, liveFrame: () => state.frame,
    inspect: inspected as unknown as LogoHost["inspect"],
    ...over,
  }, assets);
  made.host.root.append(made.controller.element);
  made.controller.element.open = true;
  made.controller.render();
  return { ...made, state, inspected, surface: () => surface };
}
const pickFile = (controller: LogoController, name = "new.svg"): void => {
  const input = controller.element.querySelector<HTMLInputElement>("#logo-file")!;
  Object.defineProperty(input, "files", { configurable: true, value: [new File(["x"], name, { type: "image/svg+xml" })] });
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
const act = (controller: LogoController, action: string): void =>
  controller.element.querySelector<HTMLElement>(`[data-logo-action="${action}"]`)!.click();
const later = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

describe("choosing a file while things change around it", () => {
  it("ignores a file chosen after the style it was meant for is no longer on screen", async () => {
    const { controller, state } = live(book());
    act(controller, "add");
    state.key = "tee/Another style";
    pickFile(controller);
    await later();
    expect(controller.element.querySelector("#logo-place")).toBeNull();
    expect(controller.element.textContent).not.toContain("Checking");
  });

  it("keeps the newest file when an earlier one finishes or fails afterwards", async () => {
    const { controller, inspected } = live(book());
    const first = deferred<Awaited<ReturnType<LogoHost["inspect"]>>>();
    const second = deferred<Awaited<ReturnType<LogoHost["inspect"]>>>();
    inspected.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
    act(controller, "add");
    pickFile(controller, "first.svg");
    act(controller, "add");
    pickFile(controller, "second.svg");
    second.resolve({ name: "second.svg", mimeType: "image/svg+xml", blob: new Blob(["b"]), widthPx: 10, heightPx: 5 });
    await later();
    expect(controller.element.querySelector(".logo-new")!.textContent).toContain("second.svg");
    const currentPreview = controller.element.querySelector(".logo-new")!;
    const focused = document.activeElement;
    const failure = new Error("late failure");
    first.reject(failure);
    await expect(first.promise).rejects.toBe(failure);
    expect(controller.element.querySelector(".logo-new")).toBe(currentPreview);
    expect(currentPreview.textContent).toContain("second.svg");
    expect(controller.element.querySelector("#logo-new-message")!.textContent).toBe("");
    expect(document.activeElement).toBe(focused);

    const current = deferred<Awaited<ReturnType<LogoHost["inspect"]>>>();
    inspected.mockImplementationOnce(() => current.promise);
    act(controller, "add");
    pickFile(controller, "current.svg");
    current.reject(failure);
    await expect(current.promise).rejects.toBe(failure);
    expect(controller.element.querySelector(".logo-new")).toBeNull();
    expect(controller.element.textContent).toContain("current.svg:");
    expect(controller.element.textContent).not.toContain("Checking current.svg");
  });

  it("drops a file whose measuring finishes after the style changed, and does not show a preview where URLs are unavailable", async () => {
    const measuring = deferred<MeasuredArtwork>();
    const { controller, state } = live(book(), { measure: () => measuring.promise });
    act(controller, "add");
    pickFile(controller);
    await later();
    state.styleId = "style-2";
    measuring.resolve({ drawable: new Blob(["x"]), vector: true, warnings: [], ink: INK });
    await later();
    expect(controller.element.querySelector(".logo-new")).toBeNull();

    const staged = live(book());
    act(staged.controller, "add");
    pickFile(staged.controller);
    await later();
    expect(staged.controller.element.querySelector(".logo-new")).not.toBeNull();
    expect(staged.controller.element.querySelector(".logo-new img")).toBeNull();
  });

  it("clears a staged file that Place finds belongs to another style, and keeps it while the drawing is unavailable", async () => {
    const { controller, state, host } = live(book());
    act(controller, "add");
    pickFile(controller);
    await later();
    state.frame = null;
    act(controller, "place");
    await later();
    expect(controller.element.querySelector("#logo-place")).not.toBeNull();
    expect(host.setBook).not.toHaveBeenCalled();
    state.frame = FRAME;
    state.key = "tee/Another style";
    act(controller, "place");
    await later();
    expect(controller.element.querySelector("#logo-place")).toBeNull();
  });

  it("does not report a store failure for a file the person has since replaced", async () => {
    const writing = deferred<void>();
    const put = vi.fn(() => writing.promise);
    const { controller, inspected } = live(book(), {}, { put, get: async () => null, remove: async () => undefined });
    act(controller, "add");
    pickFile(controller, "first.svg");
    await later();
    act(controller, "place");
    inspected.mockImplementationOnce(async (file: File) => ({ name: file.name, mimeType: "image/svg+xml", blob: file, widthPx: 1, heightPx: 1 }));
    act(controller, "add");
    pickFile(controller, "second.svg");
    await later();
    expect(put).toHaveBeenCalledOnce();
    const currentPreview = controller.element.querySelector(".logo-new")!;
    const focused = document.activeElement;
    const failure = new Error("Read-only device");
    writing.reject(failure);
    await expect(writing.promise).rejects.toBe(failure);
    expect(controller.element.querySelector("#logo-new-message")!.textContent).toBe("");
    expect(controller.element.querySelector(".logo-new")).toBe(currentPreview);
    expect(currentPreview.textContent).toContain("second.svg");
    expect(document.activeElement).toBe(focused);
  });

  it("removes a stored image that never got a logo when the style changed before it was saved", async () => {
    const writing = deferred<void>();
    const put = vi.fn(() => writing.promise);
    const remove = vi.fn(async () => undefined);
    const { controller, state, host } = live(book(), {}, { put, get: async () => null, remove });
    act(controller, "add");
    pickFile(controller);
    await later();
    act(controller, "place");
    state.key = "tee/Another style";
    writing.resolve();
    await later();
    expect(host.setBook).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith(expect.stringMatching(/^local-[0-9a-f]{32}-svg$/));
    expect(controller.element.querySelector(".logo-new")).toBeNull();

    const again = deferred<void>();
    const second = live(book(), {}, { put: () => again.promise, get: async () => null, remove });
    act(second.controller, "add");
    pickFile(second.controller, "one.svg");
    await later();
    act(second.controller, "place");
    act(second.controller, "add");
    pickFile(second.controller, "two.svg");
    await later();
    second.state.key = "tee/Another style";
    again.resolve();
    await later();
    expect(remove).toHaveBeenCalledTimes(2);
    expect(second.controller.element.querySelector(".logo-new")!.textContent).toContain("two.svg");
  });

  it("names the next free logo after every id already in the style, and carries the file's pixel size only when it has one", async () => {
    const taken = { ...base, id: "logo-1", kind: "patch" as const, pieceRole: "sleeve", assetId: undefined };
    const first = live(book(taken));
    act(first.controller, "add");
    pickFile(first.controller, "third.svg");
    await later();
    act(first.controller, "place");
    await later();
    const placements = first.surface()[KEY]!.placements as ArtworkPlacement[];
    expect(placements.map((item) => item.id)).toEqual(["logo-1", "logo-2"]);
    expect(placements[0]).toBe(taken);
    expect(placements[1]).toMatchObject({ sourcePxWidth: 200, sourcePxHeight: 100, sourceName: "third.svg" });

    const second = live(book());
    second.inspected.mockImplementationOnce(async (file: File) => ({ name: file.name, mimeType: "image/svg+xml", blob: file, widthPx: undefined, heightPx: undefined }));
    act(second.controller, "add");
    pickFile(second.controller, "fourth.svg");
    await later();
    act(second.controller, "place");
    await later();
    const [only] = second.surface()[KEY]!.placements as ArtworkPlacement[];
    expect(only!.id).toBe("logo-1");
    expect(only).not.toHaveProperty("sourcePxWidth");
  });
});

describe("the panel for records that are not ordinary logos", () => {
  it("names each logo, says when one has no image, and lists records it cannot place", async () => {
    const noImage = logo("logo-2", place(8, 0, 12), { sourceName: "" });
    delete (noImage as { assetId?: string }).assetId;
    const odd = { id: 7, kind: "print", pieceRole: "front", widthCm: -1 };
    const kept = { ...base, id: "sleeve-art", kind: "patch", pieceRole: "sleeve", assetId: undefined };
    const { controller } = live(book(logo("logo-1", place(10, 0, 8)), noImage, odd, kept));
    await controller.imagesReady();
    controller.render();
    const text = controller.element.textContent!;
    expect(text).toContain("sleeve-art on sleeve: kept from an earlier version.");
    expect(text).toMatch(/#3: .+/);
    const options = [...controller.element.querySelectorAll("#logo-select option")].map((option) => option.textContent);
    expect(options).toEqual(["mark.svg", "logo-2"]);
    expect(controller.element.querySelector(".logo-name")!.textContent).toBe("stored.svg");
    const select = controller.element.querySelector<HTMLSelectElement>("#logo-select")!;
    select.value = "1";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    controller.render();
    expect(controller.element.querySelector(".logo-name")!.textContent).toBe("logo-2");
    expect(controller.element.textContent).toContain("No image attached. Choose the image.");
  });

  it("falls back to the stored file name for the original and the reference when the image has no name", async () => {
    const { controller } = live(book(logo("logo-1", place(10, 0, 8))), {}, store({ ...stored(), name: "" }));
    await controller.imagesReady();
    expect((await controller.reference("Classic tee", "")).logos[0]!.fileName).toBe("mark.svg");
  });

  it("does nothing on a non-Tee style", () => {
    const { controller, host } = live(book(logo("logo-1", place(10, 0, 8))), { isTee: () => false });
    expect(controller.logos()).toEqual([]);
    expect(controller.hasLogo()).toBe(false);
    expect(controller.hasImageLogo()).toBe(false);
    controller.render();
    controller.syncProblem(document.createElement("div"), true);
    expect(host.root.querySelector(".logo-problem")).toBeNull();
  });
});

describe("the panel while things change", () => {
  it("lists a record whose position cannot be read, and keeps focus on Remove when the list is rewritten", async () => {
    const garbled = { ...logo("logo-2", place(8, 0, 12)), anchor: "garbled" };
    const second = { ...logo("logo-3", place(8, 0, 12)), anchor: "garbled" };
    const { controller, host } = live(book(logo("logo-1", place(10, 0, 8)), garbled));
    await controller.imagesReady();
    controller.render();
    expect(controller.element.textContent).toContain("logo-2: This artwork setting cannot be read.");
    controller.element.querySelector<HTMLElement>("[data-logo-action=discard]")!.focus();
    host.setBook(book(logo("logo-1", place(10, 0, 8)), garbled, second));
    controller.render();
    expect(document.activeElement).toBe(controller.element.querySelector("[data-logo-action=discard]"));
  });

  it("does not change a logo the drawing can no longer place", async () => {
    const { controller, state, host } = live(book(logo("logo-1", place(10, 0, 8))));
    await controller.imagesReady();
    state.frame = null;
    const width = controller.element.querySelector<HTMLInputElement>("#logo-width")!;
    width.value = "12";
    width.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(host.setBook).not.toHaveBeenCalled();
  });

  it("ignores a second Place while the first is still storing the image", async () => {
    const writing = deferred<void>();
    const put = vi.fn(() => writing.promise);
    const { controller, host } = live(book(), {}, { put, get: async () => null, remove: async () => undefined });
    act(controller, "add");
    pickFile(controller);
    await later();
    act(controller, "place");
    act(controller, "place");
    expect(put).toHaveBeenCalledTimes(1);
    writing.resolve();
    await later();
    expect(host.setBook).toHaveBeenCalledTimes(1);
  });

  it("drops a file whose inspection finishes after a newer file was chosen", async () => {
    const first = deferred<Awaited<ReturnType<LogoHost["inspect"]>>>();
    const { controller, inspected, host } = live(book(logo("logo-1", place(10, 0, 8))));
    inspected.mockImplementationOnce(() => first.promise);
    act(controller, "replace");
    pickFile(controller, "slow.svg");
    act(controller, "replace");
    pickFile(controller, "quick.svg");
    await later();
    first.resolve({ name: "slow.svg", mimeType: "image/svg+xml", blob: new Blob(["x"]), widthPx: 1, heightPx: 1 });
    await later();
    expect(controller.element.querySelector(".logo-new")!.textContent).toContain("quick.svg");
    expect(host.setBook).not.toHaveBeenCalled();
  });

  it("drops a replacement file whose logo was removed while it was being measured", async () => {
    const measuring = deferred<MeasuredArtwork>();
    let waiting = false;
    const ready = async (blob: Blob): Promise<MeasuredArtwork> => ({ drawable: blob, vector: true, warnings: [], ink: INK });
    const { controller, host } = live(book(logo("logo-1", place(10, 0, 8))), { measure: (blob) => (waiting ? measuring.promise : ready(blob)) });
    await controller.imagesReady();
    act(controller, "replace");
    waiting = true;
    pickFile(controller, "newer.svg");
    await later();
    host.setBook(book());
    measuring.resolve({ drawable: new Blob(["x"]), vector: true, warnings: [], ink: INK });
    await later();
    expect(controller.element.querySelector("#logo-place")).toBeNull();
  });

  it("drops the image when the logo it was to replace can no longer be read", async () => {
    const { controller, host, surface } = live(book(logo("logo-1", place(10, 0, 8))));
    await controller.imagesReady();
    act(controller, "replace");
    pickFile(controller, "newer.svg");
    await later();
    const unreadable = { ...logo("logo-1", place(10, 0, 8)), widthCm: -1 };
    host.setBook(book(unreadable));
    act(controller, "place");
    await later();
    expect(controller.element.querySelector("#logo-place")).toBeNull();
    expect(surface()[KEY]!.placements).toHaveLength(1);
    expect(host.commit).not.toHaveBeenCalled();
  });
});

describe("stale controls and refused fixes", () => {
  it("ignores a button or field of a logo that has since gone, and fits the artwork after returning", async () => {
    const { controller, host, state } = live(book(logo("logo-1", place(55, 0, 8))));
    await controller.imagesReady();
    controller.render();
    const remove = controller.element.querySelector<HTMLButtonElement>('[data-logo-action="remove"]')!;
    const width = controller.element.querySelector<HTMLInputElement>("#logo-width")!;
    state.key = "tee/Another style";
    state.styleId = "style-2";
    expect(remove.isConnected).toBe(true);
    remove.click();
    width.value = "12";
    width.dispatchEvent(new Event("change", { bubbles: true }));
    width.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(host.setBook).not.toHaveBeenCalled();

    state.key = KEY;
    state.styleId = "style-1";
    controller.render();
    expect(controller.referenceProblem()).not.toBeNull();
    const canvas = document.createElement("div");
    host.root.append(canvas);
    controller.syncProblem(canvas, true);
    const fit = canvas.querySelector<HTMLButtonElement>('[data-logo-action="fit"]');
    expect(fit?.textContent).toBe("Make it fit");
    fit!.click();
    expect(host.setBook).toHaveBeenCalledOnce();
    controller.render();
    expect(Number(controller.element.querySelector<HTMLInputElement>("#logo-width")!.value)).toBeLessThan(55);
    expect(controller.referenceProblem()).toBeNull();
  });

  it("offers no fix for a crowded logo an earlier version rotated, and says so once", async () => {
    const tilted = logo("logo-1", place(10, 0, 0.2, 30));
    const { controller, host } = live(book(tilted));
    await controller.imagesReady();
    const canvas = document.createElement("div");
    host.root.append(canvas);
    controller.syncProblem(canvas, true);
    const bar = canvas.querySelector(".logo-problem")!;
    expect(bar.textContent).toMatch(/^Too close to the neckband/);
    expect(bar.querySelector("button")).toBeNull();
    const level = logo("logo-1", place(10, 0, 0.2));
    const crowded = live(book(level));
    await crowded.controller.imagesReady();
    const other = document.createElement("div");
    crowded.host.root.append(other);
    crowded.controller.syncProblem(other, true);
    expect([...other.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["Move it inside"]);
    expect(other.querySelector(".logo-verdict")!.textContent).toMatch(/It cannot fit here at any size\. Move it first\.$/);
    other.querySelector<HTMLButtonElement>('[data-logo-action="move"]')!.click();
    expect(crowded.host.setBook).toHaveBeenCalledOnce();
    expect(crowded.controller.referenceProblem()).toBeNull();
  });
});

describe("the logos drawn on the garment", () => {
  const stub = (ctm: unknown | null): void => {
    Object.defineProperty(SVGElement.prototype, "getScreenCTM", {
      configurable: true, value: ctm === null ? undefined : () => ctm,
    });
  };
  afterEach(() => { delete (SVGElement.prototype as { getScreenCTM?: unknown }).getScreenCTM; });
  const identity = { inverse: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), a: 1, b: 0, c: 0, d: 1 };
  const canvasOf = (into: HTMLElement = document.body): { canvas: HTMLElement; figure: SVGGElement } => {
    const canvas = document.createElement("div");
    canvas.innerHTML = '<div id="garment-host"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><g transform="translate(40 4)"></g></svg></div>';
    into.append(canvas);
    return { canvas, figure: canvas.querySelector<SVGGElement>("g[transform]")! };
  };
  const pointerEvent = (type: string, init: MouseEventInit): MouseEvent => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
    Object.defineProperty(event, "pointerId", { value: 1 });
    return event;
  };

  it("draws nothing without a figure or a sample front, keeps keyboard focus across a redraw, and selects the mark that takes focus", async () => {
    const two = book(logo("logo-1", place(10, -8, 8)), logo("logo-2", place(10, 8, 20)));
    const { controller, host } = live(two, { sampleFront: () => null });
    controller.draw(document.createElement("div"));
    controller.draw(canvasOf().canvas);
    expect(host.root.querySelector("[data-logo-layer]")).toBeNull();

    const drawn = live(two);
    await drawn.controller.imagesReady();
    const { canvas, figure } = canvasOf(drawn.host.root);
    drawn.controller.draw(canvas);
    const marks = [...figure.querySelectorAll<SVGGElement>("[data-logo-mark]")];
    expect(marks).toHaveLength(2);
    marks[1]!.focus();
    expect(drawn.host.redraw).toHaveBeenCalled();
    // The redraw happens while the second mark has focus, so its replacement takes the focus back.
    drawn.controller.draw(canvas);
    const layers = figure.querySelectorAll("[data-logo-layer]");
    const refocused = layers[layers.length - 1]!.querySelector<SVGGElement>('[data-logo-mark="1"]')!;
    expect(document.activeElement).toBe(refocused);
    expect(refocused).not.toBe(marks[1]);
    expect(refocused.classList.contains("logo-selected")).toBe(true);
  });

  it("moves a mark with the pointer, leaves an unmoved press alone, and ignores a drawing without a screen matrix", async () => {
    const { controller, host, surface } = live(book(logo("logo-1", place(10, 0, 8))));
    await controller.imagesReady();
    const { canvas, figure } = canvasOf();
    controller.draw(canvas);
    const group = figure.querySelector<SVGGElement>("[data-logo-mark]")!;
    stub(null);
    group.dispatchEvent(pointerEvent("pointerdown", { clientX: 0, clientY: 8 }));
    group.dispatchEvent(pointerEvent("pointermove", { clientX: 3, clientY: 9 }));
    group.dispatchEvent(pointerEvent("pointerup", { clientX: 3, clientY: 9 }));
    expect(host.setBook).not.toHaveBeenCalled();

    stub(identity);
    group.dispatchEvent(pointerEvent("pointerdown", { clientX: 0, clientY: 8 }));
    group.dispatchEvent(pointerEvent("pointerup", { clientX: 0, clientY: 8 }));
    expect(host.redraw).toHaveBeenCalled();
    expect(host.commit).not.toHaveBeenCalled();

    group.dispatchEvent(pointerEvent("pointerdown", { clientX: 0, clientY: 8 }));
    group.dispatchEvent(pointerEvent("pointermove", { clientX: 3, clientY: 10 }));
    group.dispatchEvent(pointerEvent("pointerup", { clientX: 3, clientY: 10 }));
    const [moved] = surface()[KEY]!.placements as ArtworkPlacement[];
    expect(moved!.transform.dx).not.toBe(logo("logo-1", place(10, 0, 8)).transform.dx);
    expect(host.commit).toHaveBeenCalledTimes(1);
  });

  it("resizes a corner without keeping the shape when asked not to, and lets a legacy rotated logo be focused but not dragged", async () => {
    const { controller, host, surface } = live(book(logo("logo-1", place(10, 0, 8))));
    await controller.imagesReady();
    const el = controller.element;
    const keep = el.querySelector<HTMLInputElement>("#logo-keep")!;
    keep.checked = false;
    keep.dispatchEvent(new Event("change", { bubbles: true }));
    const { canvas, figure } = canvasOf();
    controller.draw(canvas);
    stub(identity);
    const handle = figure.querySelector<SVGElement>('[data-logo-handle="se"]')!;
    handle.dispatchEvent(pointerEvent("pointerdown", { clientX: 5, clientY: 13 }));
    figure.querySelector("[data-logo-mark]")!.dispatchEvent(pointerEvent("pointermove", { clientX: 9, clientY: 14 }));
    figure.querySelector("[data-logo-mark]")!.dispatchEvent(pointerEvent("pointerup", { clientX: 9, clientY: 14 }));
    const [resized] = surface()[KEY]!.placements as ArtworkPlacement[];
    expect(resized!.widthCm).not.toBe(10);
    expect(host.commit).toHaveBeenCalledTimes(1);

    const tilted = live(book(logo("logo-1", place(10, 0, 8, 30))));
    await tilted.controller.imagesReady();
    const drawing = canvasOf();
    tilted.controller.draw(drawing.canvas);
    const group = drawing.figure.querySelector<SVGGElement>("[data-logo-mark]")!;
    group.dispatchEvent(pointerEvent("pointerdown", { clientX: 0, clientY: 8 }));
    group.dispatchEvent(pointerEvent("pointermove", { clientX: 4, clientY: 10 }));
    group.dispatchEvent(pointerEvent("pointerup", { clientX: 4, clientY: 10 }));
    expect(tilted.host.commit).not.toHaveBeenCalled();
    expect(tilted.host.redraw).toHaveBeenCalled();
  });

  it("follows a drag through a lost screen matrix and a logo that went away, and moves focus on when a mark refuses it", async () => {
    const { controller, host } = live(book(logo("logo-1", place(10, 0, 8))));
    await controller.imagesReady();
    const { canvas, figure } = canvasOf(host.root);
    controller.draw(canvas);
    const group = figure.querySelector<SVGGElement>("[data-logo-mark]")!;
    const capture = vi.fn();
    (group as unknown as { setPointerCapture: unknown }).setPointerCapture = capture;
    stub(identity);
    group.dispatchEvent(pointerEvent("pointerdown", { clientX: 0, clientY: 8 }));
    expect(capture).toHaveBeenCalledWith(1);
    stub(null);
    group.dispatchEvent(pointerEvent("pointermove", { clientX: 3, clientY: 9 }));
    stub(identity);
    host.setBook(book());
    group.dispatchEvent(pointerEvent("pointermove", { clientX: 3, clientY: 9 }));
    group.dispatchEvent(pointerEvent("pointerup", { clientX: 3, clientY: 9 }));
    expect(host.commit).not.toHaveBeenCalled();

    const again = live(book(logo("logo-1", place(10, 0, 8))));
    await again.controller.imagesReady();
    (document.activeElement as HTMLElement).blur();
    const drawn = canvasOf(again.host.root);
    again.controller.draw(drawn.canvas);
    drawn.figure.querySelector<SVGGElement>("[data-logo-mark]")!.focus = () => undefined;
    again.controller.focusLogo();
    expect(document.activeElement).toBe(again.controller.element.querySelector("#logo-width"));
    // Nothing on screen takes the focus: the person is left where they were.
    (document.activeElement as HTMLElement).blur();
    vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(() => undefined);
    vi.spyOn(SVGElement.prototype, "focus").mockImplementation(() => undefined);
    again.controller.focusLogo();
    expect(document.activeElement).toBe(document.body);
  });
});
