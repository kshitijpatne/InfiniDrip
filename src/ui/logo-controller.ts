// The Classic Tee logo: one controller for the saved records, the Style panel,
// the logo drawn on the garment, and what the outputs say about it.
//
// The surface book stays the only stored state. Every edit replaces a record
// and goes through the app's own history, so Undo, Redo, recovery and Save see
// logos exactly as they see the rest of the design. Records the user has not
// edited are never rewritten.

import "./logo-panel.css";
import { logoFileProblem } from "./logo-file-message";
import type { Piece } from "../drafting/piece";
import type { PlacementReference } from "../export/placement-pdf";
import type { Note } from "../guidance/note";
import { storeArtworkFile, type ArtworkAssetStore } from "../surface/artwork-store";
import type { InspectedArtworkFile } from "../surface/artwork-file";
import { placementError, placementErrorText, type ArtworkPlacement } from "../surface/placement";
import {
  nextZOrder, surfaceAdd, surfaceList, surfaceRemoveAt, surfaceSetAt, type SurfaceBook,
} from "../surface/store";
import {
  acrossWords, cm1, fileBox, frontRecordKind, logoName, makerNumbers, markCorners, placementWords, readPlacement,
  writeRecord, type LogoPlacement,
} from "../surface/tee-logo";
import { v8TeeFrontFrame, type V8TeeFrame, type V8TeeInput } from "../surface/tee-v8-frame";
import {
  checkPlacement, clearanceText, largestFit, nearestFit, teePrintArea, type ClearanceResult, type PrintArea,
} from "../surface/print-area";
import { UnusableArtwork, type MeasuredArtwork, type ReadPixels } from "../surface/visible-mark";

export interface LogoHost {
  readonly root: HTMLElement;
  readonly assetStore: ArtworkAssetStore;
  inspect(file: File): Promise<InspectedArtworkFile>;
  measure(blob: Blob, mimeType: string): Promise<MeasuredArtwork>;
  readPixels: ReadPixels;
  isTee(): boolean;
  /** Surface-book key of the style on screen, and its name. */
  key(): string;
  projectStyleId(): string | null;
  styleName(): string;
  book(): SurfaceBook;
  setBook(book: SurfaceBook): void;
  /** The measurements that shape the Tee front, for a saved style. */
  body(styleName: string): V8TeeInput;
  bodyValid(): boolean;
  /** The drafted Tee front at the sample size and at the chosen output size. */
  sampleFront(): Piece | null;
  outputFront(): { readonly label: string; readonly front: Piece | null };
  sizeFronts(): readonly { readonly label: string; readonly front: Piece | null }[];
  /** Today's cut-box centre, which older readers of the saved record use. */
  liveFrame(): V8TeeFrame | null;
  catalogAsset(assetId: string): { readonly url: string; readonly name: string; readonly mimeType: string } | null;
  /** Record one Undo step (keys with the same gesture merge) and redraw. */
  commit(gesture: string | null): void;
  /** Show the garment drawing where the panel was in its place. */
  revealDrawing(): void;
  /** True where the garment without a logo should say how to add one and how big 10 cm is. */
  promptOnGarment?(): boolean;
  /** Show the panel where one pane hides it, so a chosen file's placement or refusal is in view. */
  revealControls?(): void;
  endGesture(): void;
  redraw(): void;
}

type Block = readonly [key: string, html: string];

/** Why a logo cannot be printed, and each fix that would actually work. */
interface Refusal {
  readonly words: string;
  readonly move: LogoPlacement | null;
  readonly fit: LogoPlacement | null;
}

interface Asset {
  state: "loading" | "ready" | "missing" | "unusable";
  name: string;
  blob?: Blob;
  measured?: MeasuredArtwork;
  url?: string;
  message?: string;
  /** Settles when the image has been read and measured, or refused. */
  loading?: Promise<void>;
}

export interface LogoEntry {
  readonly index: number;
  readonly record: ArtworkPlacement;
  readonly placement: LogoPlacement;
  readonly asset: Asset | null;
}

interface UploadIntent {
  readonly key: string;
  readonly styleId: string | null;
  readonly replacement: { readonly index: number; readonly id: string; readonly assetId: string | undefined } | null;
}

const KEY_GESTURE = "tee:logo:keys";
/** The empty-state prompt, in the same neck-point cm the first logo is placed in. */
const PROMPT = { width: 19, height: 7.5, down: 7.5 } as const;
/** Below this, a raster print may look soft. Advice only, never a block. */
const SOFT_PPI = 150;
const SVG = "http://www.w3.org/2000/svg";
const CENTRE_CHEST = { downCm: 7.5, acrossCm: 0 };
const SNAP_CM = 0.6;
/** Room for a focused control's ring above the pinned strip. */
const RING_PX = 8;
const tenth = (value: number): number => Math.round(value * 10) / 10;
const esc = (value: string): string => value.replace(/[&<>"]/g,
  (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
const bytesOf = (blob: Blob): Promise<ArrayBuffer> => typeof blob.arrayBuffer === "function" ? blob.arrayBuffer()
  : new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new Error("Could not read the image."));
    reader.readAsArrayBuffer(blob);
  });

const FIELDS = {
  width: { label: "Width", min: 0, max: 60, message: "Enter a width above 0 and up to 60 cm." },
  height: { label: "Height", min: 0, max: 60, message: "Enter a height above 0 and up to 60 cm." },
  down: { label: "Down", min: -30.1, max: 80, message: "Enter a distance from -30 to 80 cm." },
  across: { label: "Across", min: -40.1, max: 40, message: "Enter a distance from -40 to 40 cm." },
} as const;
type FieldId = keyof typeof FIELDS;

export class LogoController {
  readonly element: HTMLDetailsElement;
  private readonly host: LogoHost;
  private readonly body: HTMLElement;
  private readonly live: HTMLElement;
  private readonly picker: HTMLInputElement;
  /** The reason a logo cannot be printed and its fixes: one node, moved to
   * wherever the person is looking. */
  private readonly bar: HTMLElement;
  /** Follows the strip's height as its message wraps differently. */
  private readonly resized: ResizeObserver | null = null;
  private announced = "";
  private refusalMemo: { readonly key: string; readonly value: Refusal } | null = null;
  private readonly assets = new Map<string, Asset>();
  /** Per record: the saved body it was first read against. */
  private readonly seen = new WeakMap<object, { readonly frame: V8TeeFrame; readonly body: string }>();
  private areas = new WeakMap<Piece, PrintArea>();
  private selected = 0;
  private keepShape = true;
  private refused: { field: FieldId; text: string } | null = null;
  private pending: { inspected: InspectedArtworkFile; measured: MeasuredArtwork; url: string } | null = null;
  private fileMessage = "";
  private pickerIntent: UploadIntent | null | false = null;
  private uploadIntent: UploadIntent | null = null;
  private busy = false;
  private drag: {
    readonly index: number; readonly mode: string; readonly start: { x: number; y: number };
    readonly from: LogoPlacement; next: LogoPlacement; readonly group: SVGGElement;
  } | null = null;
  private keyTimer = 0;
  /** What each panel block was last written from. */
  private readonly written = new WeakMap<Element, string>();

  constructor(host: LogoHost) {
    this.host = host;
    this.element = host.root.ownerDocument.createElement("details");
    this.element.id = "style-artwork";
    this.element.innerHTML = '<summary></summary><div class="logo-panel"></div>'
      + '<input id="logo-file" type="file" accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml" hidden>';
    this.body = this.element.querySelector(".logo-panel")!;
    this.picker = this.element.querySelector("input")!;
    this.live = host.root.ownerDocument.createElement("p");
    this.live.className = "logo-live";
    this.live.setAttribute("role", "status");
    this.live.setAttribute("aria-live", "polite");
    host.root.append(this.live);
    this.bar = host.root.ownerDocument.createElement("div");
    this.bar.className = "logo-problem";
    this.bar.addEventListener("click", (event) => this.onClick(event));
    const Observer = host.root.ownerDocument.defaultView?.ResizeObserver;
    if (Observer) {
      this.resized = new Observer(() => this.reserve());
      this.resized.observe(this.bar);
    }
    this.element.addEventListener("click", (event) => this.onClick(event));
    this.element.addEventListener("change", (event) => this.onChange(event));
    this.element.addEventListener("input", (event) => this.onInput(event));
    this.element.addEventListener("dragover", (event) => event.preventDefault());
    this.element.addEventListener("drop", (event) => this.onDrop(event as DragEvent));
    this.element.addEventListener("keydown", (event) => this.onFieldKey(event));
  }

  /** Drop a staged file and release its preview. */
  private clearPending(): void {
    if (this.pending?.url) URL.revokeObjectURL?.(this.pending.url);
    this.pending = null;
    this.uploadIntent = null;
    this.busy = false;
  }

  dispose(): void {
    clearTimeout(this.keyTimer);
    this.clearPending();
    for (const asset of this.assets.values()) if (asset.url) URL.revokeObjectURL?.(asset.url);
    this.assets.clear();
    this.live.remove();
    this.resized?.disconnect();
    this.bar.remove();
  }

  announce(text: string): void {
    this.live.textContent = text;
  }

  /* ── Saved records ─────────────────────────────────────────────────── */

  private bodyKey(styleName: string): string {
    const body = this.host.body(styleName);
    return JSON.stringify([body.chest, body.ease, body.shoulderWidth, body.length, body.armholeDepth,
      body.options?.teeVNeckDropCm ?? null, body.options?.teeScoopNeckDropCm ?? null,
      body.options?.chestEase ?? null, body.raglan === true]);
  }

  private memory(record: ArtworkPlacement, styleName: string): { readonly frame: V8TeeFrame; readonly body: string } {
    let entry = this.seen.get(record);
    if (!entry) {
      entry = { frame: v8TeeFrontFrame(this.host.body(styleName)), body: this.bodyKey(styleName) };
      this.seen.set(record, entry);
    }
    return entry;
  }

  private teeRecords(): { key: string; styleName: string; index: number; record: ArtworkPlacement }[] {
    return Object.entries(this.host.book()).filter(([key]) => key.startsWith("tee/")).flatMap(([key, surface]) =>
      surface.placements.flatMap((item, index) => frontRecordKind(item) === "logo"
        ? [{ key, styleName: surface.styleName, index, record: item as ArtworkPlacement }] : []));
  }

  /** Remember what each record was saved against, and fetch its image. Reads only. */
  prime(): void {
    if (this.pickerIntent && !this.uploadIsCurrent(this.pickerIntent)) this.pickerIntent = false;
    if (this.uploadIntent && !this.uploadIsCurrent(this.uploadIntent)) {
      this.clearPending();
      this.fileMessage = "";
    }
    if (!this.host.bodyValid()) return;
    for (const { record, styleName } of this.teeRecords()) {
      this.memory(record, styleName);
      if (record.assetId) this.asset(record.assetId, record.sourceName);
    }
  }

  /** The user changed the Tee: each logo keeps its size and its Down/Across,
   * so its record is rewritten against the new body, in the same Undo step. */
  settle(): void {
    if (!this.host.bodyValid()) return;
    const live = this.host.liveFrame();
    if (!live) return;
    let book = this.host.book();
    for (const { key, styleName, index, record } of this.teeRecords()) {
      const entry = this.seen.get(record);
      const body = this.bodyKey(styleName);
      if (!entry || entry.body === body) continue;
      const next = writeRecord(record, this.placementOf(record, styleName), live);
      this.seen.set(next, { frame: entry.frame, body });
      book = surfaceSetAt(book, key, index, next);
    }
    if (book !== this.host.book()) this.host.setBook(book);
  }

  private placementOf(record: ArtworkPlacement, styleName: string): LogoPlacement {
    const measured = record.assetId ? this.assets.get(record.assetId)?.measured?.ink ?? null : null;
    return readPlacement(record, this.memory(record, styleName).frame, measured);
  }

  /** The logos of the style on screen, in stored order. */
  logos(): LogoEntry[] {
    if (!this.host.isTee()) return [];
    return surfaceList(this.host.book(), this.host.key()).flatMap((record, index) =>
      frontRecordKind(record) === "logo" ? [{
        index, record, placement: this.placementOf(record, this.host.styleName()),
        asset: record.assetId ? this.asset(record.assetId, record.sourceName) : null,
      }] : []);
  }

  hasLogo(): boolean {
    return this.host.isTee() && surfaceList(this.host.book(), this.host.key()).some((item) => frontRecordKind(item) === "logo");
  }

  /** The placement outputs exist for logos with an image. A front entry that
   * never had one keeps the earlier print sheet and Tech Pack wording. */
  hasImageLogo(): boolean {
    return this.host.isTee() && surfaceList(this.host.book(), this.host.key())
      .some((item) => frontRecordKind(item) === "logo" && Boolean((item as ArtworkPlacement).assetId));
  }

  private current(): LogoEntry | null {
    const logos = this.logos();
    return logos.find((logo) => logo.index === this.selected) ?? logos[0] ?? null;
  }

  /* ── Images ────────────────────────────────────────────────────────── */

  private asset(assetId: string, sourceName: string): Asset {
    let asset = this.assets.get(assetId);
    if (asset) return asset;
    asset = { state: "loading", name: sourceName };
    this.assets.set(assetId, asset);
    asset.loading = this.load(assetId, asset);
    return asset;
  }

  /** Wait for every logo image of the style on screen to be read. */
  async imagesReady(): Promise<void> {
    await Promise.all(this.logos().map((logo) => logo.asset?.loading));
  }

  private async load(assetId: string, asset: Asset): Promise<void> {
    try {
      const bundled = this.host.catalogAsset(assetId);
      let blob: Blob;
      let mimeType: string;
      if (bundled) {
        const response = await fetch(bundled.url);
        if (!response.ok) throw new Error("missing");
        blob = await response.blob();
        mimeType = bundled.mimeType;
        asset.name = bundled.name;
      } else {
        const stored = await this.host.assetStore.get(assetId);
        if (!stored) throw new Error("missing");
        ({ blob, mimeType } = stored);
        asset.name = stored.name;
      }
      asset.blob = blob;
      this.show(asset, await this.host.measure(blob, mimeType));
    } catch (error) {
      asset.state = error instanceof UnusableArtwork ? "unusable" : "missing";
      asset.message = error instanceof UnusableArtwork ? error.message : "Image missing: choose it again.";
    }
    this.host.redraw();
  }

  private show(asset: Asset, measured: MeasuredArtwork): void {
    asset.measured = measured;
    asset.state = "ready";
    if (typeof URL.createObjectURL === "function") asset.url = URL.createObjectURL(measured.drawable);
  }

  /* ── Rules ─────────────────────────────────────────────────────────── */

  private areaOf(front: Piece): PrintArea {
    let area = this.areas.get(front);
    if (!area) {
      area = teePrintArea(front);
      this.areas.set(front, area);
    }
    return area;
  }

  private verdict(front: Piece | null, placement: LogoPlacement): ClearanceResult | null {
    return front ? checkPlacement(this.areaOf(front), placement) : null;
  }

  /** The searches for a fix run once per refused placement, not on every redraw. */
  private refusal(front: Piece | null, placement: LogoPlacement): Refusal | null {
    const result = this.verdict(front, placement);
    if (!result || result.ok) return null;
    const area = this.areaOf(front!);
    const key = JSON.stringify([placement, area.elements]);
    if (this.refusalMemo?.key === key) return this.refusalMemo.value;
    // A logo rotated by an earlier version has no fixes until it is made level.
    const level = placement.rotationDeg % 360 === 0;
    const move = level ? nearestFit(area, placement) : null;
    const fit = level ? largestFit(area, placement) : null;
    const note = !level || (move && fit) ? ""
      : move ? " It cannot fit here at any size. Move it first."
        : fit ? " No nearby spot fits this size. Make it smaller."
          : " Neither fix works here. Change Down, Across or Width.";
    const value = { words: clearanceText(result) + note, move, fit };
    this.refusalMemo = { key, value };
    return value;
  }

  /** Sizes of the run where this placement does not fit. */
  private unfitSizes(placement: LogoPlacement): string[] {
    return this.host.sizeFronts().flatMap(({ label, front }) => {
      const result = this.verdict(front, placement);
      return result && !result.ok ? [label] : [];
    });
  }

  /** Why the placement reference cannot be made, or null when it can. */
  referenceProblem(front: Piece | null = this.host.outputFront().front): string | null {
    const logos = this.logos();
    if (logos.length === 0) return "Add a logo to make this file.";
    for (const logo of logos) {
      if (!logo.record.assetId) return "Choose the image for this logo.";
      if (logo.asset?.state === "loading") return "The image is still being checked.";
      // A logo with an image always has an asset, and a refused one always says why.
      if (logo.asset!.state !== "ready") return logo.asset!.message!;
      const result = this.verdict(front, logo.placement);
      if (!result) return "Fix the pattern first.";
      if (!result.ok) return clearanceText(result);
    }
    return null;
  }

  /** Check advice for a logo that cannot be printed where it sits. It blocks no file. */
  guidance(): Note[] {
    const front = this.host.sampleFront();
    const logos = this.logos();
    return logos.flatMap((logo, at) => {
      const result = this.verdict(front, logo.placement);
      if (!result || result.ok) return [];
      const name = logoName(logo.record.id, at + 1, logos.length);
      const subject = name === logo.record.id ? `Artwork "${name}"` : name;
      return [{ level: "warn" as const, field: `surface-${logo.index}-scale`, text: `${subject}: ${clearanceText(result)}` }];
    });
  }

  /** The maker's words for one stored record in a Tech Pack, or null to leave it as stored. */
  artworkText(record: ArtworkPlacement): string | null {
    if (!this.host.isTee() || frontRecordKind(record) !== "logo" || !record.assetId) return null;
    const placement = this.placementOf(record, this.host.styleName());
    const asset = this.asset(record.assetId, record.sourceName);
    if (asset.state === "loading") throw new Error("The logo image is still being checked. Try again.");
    const at = makerNumbers(placement);
    const unfit = this.unfitSizes(placement);
    const measured = asset.state === "ready" ? "" : " Image not available: size is the whole file.";
    const logos = this.logos();
    const name = logoName(record.id, logos.findIndex((logo) => logo.record === record) + 1, logos.length);
    return `${name} - Tee front. Printed size (visible mark) ${cm1(placement.widthCm)} x ${cm1(placement.heightCm)} cm. `
      + `Down ${cm1(at.downCm)} cm from the neck seam at centre front to the top of the mark. `
      + `Across: ${acrossWords(at.acrossCm)}.`
      + (placement.rotationDeg % 360 === 0 ? "" : ` Rotated ${placement.rotationDeg} degrees.`)
      + ` File: ${record.sourceName}.${measured}`
      + (unfit.length ? ` DOES NOT FIT size ${unfit.join(", ")}.` : "");
  }

  /** Everything the placement PDF draws, from the same placements as the screen. */
  async reference(garment: string, measurements: string): Promise<PlacementReference> {
    const { label, front } = this.host.outputFront();
    const problem = this.referenceProblem(front);
    if (problem) throw new Error(problem);
    const area = this.areaOf(front!);
    const logos: PlacementReference["logos"][number][] = [];
    for (const { record, placement, asset } of this.logos()) {
      const measured = asset!.measured!;
      const box = fileBox(placement);
      const longest = Math.min(3000, Math.max(1, Math.ceil((Math.max(box.width, box.height) / 2.54) * 300)));
      const scale = longest / Math.max(placement.ink.unitsW, placement.ink.unitsH);
      // Rasters are never enlarged; vectors are drawn for 300 dpi at print size.
      const factor = measured.vector ? scale : Math.min(1, scale);
      const image = await this.host.readPixels(measured.drawable,
        Math.max(1, Math.round(placement.ink.unitsW * factor)), Math.max(1, Math.round(placement.ink.unitsH * factor)));
      const digest = await crypto.subtle.digest("SHA-256", await bytesOf(asset!.blob!));
      logos.push({
        placement,
        image: { width: image.width, height: image.height, rgba: image.data },
        fileName: asset!.name || record.sourceName,
        sha256: [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join(""),
        vector: measured.vector,
      });
    }
    const unfit = this.logos().flatMap((logo) => this.unfitSizes(logo.placement));
    return {
      garment,
      sizeLabel: label,
      outline: area.outline,
      neckY: area.neckY,
      logos,
      measurements,
      notPlaced: surfaceList(this.host.book(), this.host.key()).flatMap((item) => frontRecordKind(item) === "logo" ? []
        : [`${String((item as { id?: unknown }).id)} (${String((item as { pieceRole?: unknown }).pieceRole)})`]),
      sizeNotes: unfit.length ? [`Does not fit size ${[...new Set(unfit)].join(", ")}.`] : [],
    };
  }

  /** The original file of the selected logo, byte for byte. */
  original(): { readonly blob: Blob; readonly name: string } | null {
    const asset = this.current()?.asset;
    return asset?.blob ? { blob: asset.blob, name: asset.name } : null;
  }

  /* ── Edits ─────────────────────────────────────────────────────────── */

  private replaceRecord(index: number, next: ArtworkPlacement, gesture: string | null = null): void {
    this.seen.set(next, { frame: v8TeeFrontFrame(this.host.body(this.host.styleName())), body: this.bodyKey(this.host.styleName()) });
    this.host.setBook(surfaceSetAt(this.host.book(), this.host.key(), index, next));
    this.host.commit(gesture);
  }

  private apply(entry: LogoEntry, placement: LogoPlacement, gesture: string | null = null): void {
    const live = this.host.liveFrame();
    if (!live) return;
    this.refused = null;
    const problem = this.expectProblem(placement);
    this.replaceRecord(entry.index, writeRecord(entry.record, placement, live), gesture);
    this.announce(`Logo ${placementWords(placement)}.${problem}`);
  }

  /** The reason this placement will show, said once by the edit's own sentence. */
  private expectProblem(placement: LogoPlacement): string {
    this.announced = this.refusal(this.host.outputFront().front, placement)?.words ?? "";
    return this.announced ? ` ${this.announced}` : "";
  }

  private remove(index: number): void {
    this.refused = null;
    this.host.setBook(surfaceRemoveAt(this.host.book(), this.host.key(), index));
    this.host.commit(null);
    this.announce("Artwork removed. Undo brings it back.");
    this.focusFirst("#logo-add", "[data-logo-action=remove]", "[data-logo-mark]", "#narrow-workspace-toggle");
  }

  private intentFor(replacement: LogoEntry | null): UploadIntent {
    return { key: this.host.key(), styleId: this.host.projectStyleId(), replacement: replacement && {
      index: replacement.index, id: replacement.record.id, assetId: replacement.record.assetId,
    } };
  }

  private uploadIsCurrent(intent: UploadIntent): boolean {
    if (intent.key !== this.host.key() || intent.styleId !== this.host.projectStyleId()) return false;
    if (!intent.replacement) return true;
    const { index, id, assetId } = intent.replacement;
    const target = surfaceList(this.host.book(), intent.key)[index];
    // The record must still be a logo this panel can place, not only carry the same id and image.
    return target?.id === id && target.assetId === assetId && this.logos().some((logo) => logo.index === index);
  }

  private replacementFor(intent: UploadIntent): LogoEntry | null {
    const target = intent.replacement;
    return target ? this.logos().find((logo) => logo.index === target.index)! : null;
  }

  private async choose(file: File, intent: UploadIntent): Promise<void> {
    if (!this.uploadIsCurrent(intent)) return;
    this.clearPending();
    this.uploadIntent = intent;
    this.host.revealControls?.();
    this.busy = true;
    this.fileMessage = `Checking ${file.name}…`;
    this.render();
    try {
      const inspected = await this.host.inspect(file);
      if (this.uploadIntent !== intent) return;
      const measured = await this.host.measure(inspected.blob, inspected.mimeType);
      if (this.uploadIntent !== intent || !this.uploadIsCurrent(intent)) return;
      this.pending = {
        inspected, measured,
        url: typeof URL.createObjectURL === "function" ? URL.createObjectURL(measured.drawable) : "",
      };
      this.fileMessage = "";
    } catch (error) {
      if (this.uploadIntent === intent) this.fileMessage = `${file.name}: ${logoFileProblem(error)}`;
    }
    if (this.uploadIntent !== intent) return;
    this.busy = false;
    this.render();
    this.element.querySelector<HTMLElement>(this.pending ? "#logo-new-width, #logo-place" : "#logo-add, [data-logo-action=replace]")?.focus();
  }

  private async place(): Promise<void> {
    const pending = this.pending;
    const intent = this.uploadIntent;
    if (!pending || !intent || this.busy) return;
    const { inspected, measured } = pending;
    if (!this.uploadIsCurrent(intent)) {
      // Undo or Remove took the logo away while the new file was waiting.
      this.clearPending();
      this.render();
      return;
    }
    const input = this.element.querySelector<HTMLInputElement>("#logo-new-width")!;
    const initialReplacement = this.replacementFor(intent);
    const width = initialReplacement ? initialReplacement.placement.widthCm : input.value.trim() === "" ? NaN : Number(input.value);
    if (!(width > 0) || width > 60) {
      this.fileMessage = `${FIELDS.width.message} Nothing was placed.`;
      input.setAttribute("aria-invalid", "true");
      this.element.querySelector("#logo-new-message")!.textContent = this.fileMessage;
      input.focus();
      return;
    }
    if (!this.host.liveFrame()) return;
    this.busy = true;
    const { key } = intent;
    let assetId: string;
    try {
      assetId = await storeArtworkFile(inspected, this.host.assetStore);
    } catch {
      if (this.uploadIntent === intent) {
        this.busy = false;
        this.fileMessage = "The image could not be stored, so nothing was added. Try again.";
        this.render();
        // Keep the staged file and the width the person typed so Try again is one click.
        const again = this.element.querySelector<HTMLInputElement>("#logo-new-width");
        if (again) again.value = input.value;
      }
      return;
    }
    const live = this.uploadIntent === intent && this.uploadIsCurrent(intent) ? this.host.liveFrame() : null;
    if (!live) {
      if (this.uploadIntent === intent) {
        this.clearPending();
        this.render();
      }
      // This id has never been attached to a placement.
      await this.host.assetStore.remove(assetId).catch(() => undefined);
      return;
    }
    const replaced = this.replacementFor(intent);
    const placedWidth = replaced?.placement.widthCm ?? width;
    const asset: Asset = { state: "loading", name: inspected.name, blob: inspected.blob };
    this.show(asset, measured);
    this.assets.set(assetId, asset);
    const ratio = measured.ink.h / measured.ink.w;
    const sized = {
      widthCm: placedWidth, heightCm: placedWidth * ratio, ink: measured.ink,
      sourcePx: inspected.widthPx && inspected.heightPx
        ? { sourcePxWidth: inspected.widthPx, sourcePxHeight: inspected.heightPx } : {},
    };
    this.clearPending();
    this.fileMessage = "";
    this.refused = null;
    const placed: LogoPlacement = replaced
      ? { ...replaced.placement, widthCm: sized.widthCm, heightCm: sized.heightCm, ink: sized.ink }
      : { widthCm: sized.widthCm, heightCm: sized.heightCm, ...CENTRE_CHEST, rotationDeg: 0, ink: sized.ink };
    const problem = this.expectProblem(placed);
    if (replaced) {
      const { sourcePxWidth: _w, sourcePxHeight: _h, ...rest } = replaced.record;
      this.replaceRecord(replaced.index,
        writeRecord({ ...rest, assetId, sourceName: inspected.name, ...sized.sourcePx }, placed, live));
    } else {
      const list = surfaceList(this.host.book(), key);
      const ids = new Set(list.map((item) => item.id));
      let n = 1;
      while (ids.has(`logo-${n}`)) n++;
      const record = writeRecord({
        id: `logo-${n}`, kind: "print", pieceRole: "front", widthCm: 1, heightCm: 1,
        transform: { dx: 0, dy: 0, scale: 1, rotationDeg: 0 }, zOrder: nextZOrder(list),
        sourceName: inspected.name, assetId, ...sized.sourcePx,
      }, placed, live);
      this.seen.set(record, { frame: live, body: this.bodyKey(this.host.styleName()) });
      this.host.setBook(surfaceAdd(this.host.book(), key, this.host.styleName(), record));
      this.selected = list.length;
      this.host.commit(null);
    }
    this.announce(`Logo placed: ${placementWords(placed)}. Save to keep it.${problem}`);
    // A new logo is shown on the Tee even where the panel hid the drawing.
    if (!replaced) this.host.revealDrawing();
    this.focusLogo();
  }

  /* ── Panel ─────────────────────────────────────────────────────────── */

  private pendingMarkup(): string {
    const p = this.pending;
    if (!p) return this.fileMessage ? `<p class="logo-error" id="logo-new-message" role="alert">${esc(this.fileMessage)}</p>` : "";
    const unit = p.measured.vector ? "units" : "px";
    const { ink } = p.measured;
    const mark = ink.w === ink.unitsW && ink.h === ink.unitsH ? ""
      : `<p class="logo-note">Size is the visible mark: ${tenth(ink.w)} × ${tenth(ink.h)} of ${tenth(ink.unitsW)} × ${tenth(ink.unitsH)} ${unit}.</p>`;
    return `<div class="logo-new">${p.url ? `<img src="${p.url}" alt="">` : ""}<p class="logo-note">${esc(p.inspected.name)}</p>${mark}`
      + p.measured.warnings.map((warning) => `<p class="logo-warn">${esc(warning)}</p>`).join("")
      + (this.uploadIntent?.replacement == null ? '<label class="logo-field"><span>Printed width, cm</span><input id="logo-new-width" type="number" min="0.1" max="60" step="0.1" value="20"></label>'
        + `<p class="logo-note" id="logo-new-height">Height ${cm1(20 * ink.h / ink.w)} cm</p>` : "")
      + `<p class="logo-error" id="logo-new-message" role="alert">${esc(this.fileMessage)}</p>`
      + `<div class="logo-actions"><button type="button" id="logo-place" data-logo-action="place">${this.uploadIntent?.replacement == null ? "Place on Tee" : "Use this image"}</button>`
      + '<button type="button" data-logo-action="cancel">Cancel</button></div></div>';
  }

  private fieldMarkup(id: FieldId, value: string, guidance = ""): string {
    const refused = this.refused?.field === id ? this.refused : null;
    return `<label class="logo-field"><span>${FIELDS[id].label}, cm</span>`
      + `<input id="logo-${id}" data-logo-field="${id}" inputmode="decimal" value="${esc(refused ? refused.text : value)}"`
      + (guidance ? ` data-guidance-control="${guidance}"` : "")
      + `${refused ? ' aria-invalid="true"' : ""} aria-describedby="logo-${id}-error"></label>`
      + `<p class="logo-error" id="logo-${id}-error">${refused ? `${FIELDS[id].message} Nothing was changed.` : ""}</p>`;
  }

  private resolutionMarkup({ asset, placement }: LogoEntry): string {
    if (!asset?.measured || asset.measured.vector) return "";
    const ppi = placement.ink.w / (placement.widthCm / 2.54);
    return ppi < SOFT_PPI
      ? `<p class="logo-warn">${Math.round(ppi)} pixels per inch at this size: may print soft. ${SOFT_PPI} or more is safer.</p>` : "";
  }

  /** The selected logo's panel as keyed blocks, so unchanged controls stay put. */
  private logoBlocks(logo: LogoEntry, logos: readonly LogoEntry[]): Block[] {
    const { placement: p, asset, record } = logo;
    const at = makerNumbers(p);
    const level = p.rotationDeg % 360 === 0;
    const result = this.verdict(this.host.outputFront().front, p);
    const unfit = result?.ok ? this.unfitSizes(p) : [];
    const actions = (buttons: string): string => `<div class="logo-actions">${buttons}</div>`;
    const button = (action: string, label: string): string => `<button type="button" data-logo-action="${action}">${label}</button>`;
    return [
      ["select", logos.length > 1 ? `<label class="logo-field"><span>Logo</span><select id="logo-select">${logos.map((item) =>
        `<option value="${item.index}"${item.index === logo.index ? " selected" : ""}>${esc(item.record.sourceName || item.record.id)}</option>`).join("")}</select></label>` : ""],
      ["name", `<p class="logo-name">${esc(asset?.name || record.sourceName || record.id)}</p>`
        + (asset && asset.state !== "ready" ? `<p class="logo-error">${esc(asset.state === "loading" ? "Checking the image…" : asset.message!)}</p>` : "")
        + (!record.assetId ? '<p class="logo-error">No image attached. Choose the image.</p>' : "")
        + (asset?.measured?.warnings ?? []).map((warning) => `<p class="logo-warn">${esc(warning)}</p>`).join("")],
      ["resolution", this.resolutionMarkup(logo)],
      ...(level ? [
        ["width", this.fieldMarkup("width", cm1(p.widthCm), `surface-${logo.index}-scale`)],
        ["height", this.fieldMarkup("height", cm1(p.heightCm))],
        ["keep", `<label class="logo-check"><input type="checkbox" id="logo-keep"${this.keepShape ? " checked" : ""}> Keep shape</label>`],
        ["down", this.fieldMarkup("down", cm1(at.downCm))],
        ["across", this.fieldMarkup("across", cm1(at.acrossCm))],
        ["help", '<p class="logo-note">Down: neck seam to top. Across: centre front to middle, + is the wearer’s left.</p>'],
      ] satisfies Block[] : [
        ["rotated", `<p class="logo-warn">Rotated ${p.rotationDeg}° by an earlier version.</p>` + actions(button("level", "Make level"))],
      ] satisfies Block[]),
      ["sizes", unfit.length ? `<p class="logo-error">Does not fit size ${esc(unfit.join(", "))}.</p>` : ""],
      ["actions", actions(button("replace", "Replace image") + button("remove", "Remove logo"))],
    ];
  }

  /** The logo that cannot be printed where it sits, the selected one first. */
  private problem(): { readonly logo: LogoEntry; readonly refusal: Refusal } | null {
    const front = this.host.outputFront().front;
    for (const logo of [this.current(), ...this.logos()]) {
      if (!logo) continue;
      const refusal = this.refusal(front, logo.placement);
      if (refusal) return { logo, refusal };
    }
    return null;
  }

  /** Show the one reason and its fixes beside the drawing, or at the foot of the
   * fields when the drawing is not displayed. */
  syncProblem(canvas: HTMLElement, show: boolean): void {
    const problem = show && this.host.isTee() ? this.problem() : null;
    if (!problem) {
      this.bar.remove();
      this.reserve();
      this.announced = "";
      return;
    }
    const { logo, refusal: { words, move, fit } } = problem;
    const fix = (action: string, label: string, works: LogoPlacement | null): string => works
      ? `<button type="button" data-logo-action="${action}" data-logo-index="${logo.index}">${label}</button>` : "";
    const html = `<p class="logo-verdict">${esc(words)}</p>`
      + (move || fit ? `<div class="logo-actions">${fix("move", "Move it inside", move)}${fix("fit", "Make it fit", fit)}</div>` : "");
    if (this.written.get(this.bar) !== html) {
      this.written.set(this.bar, html);
      this.bar.innerHTML = html;
    }
    const shown = (element: Element): boolean => element.getClientRects().length > 0;
    // Never inside the Artwork section: its own click listener would act again.
    const fields = this.host.root.querySelector<HTMLElement>("#studio-inspector");
    const target = !shown(canvas) && fields && shown(fields) ? fields : canvas;
    // Pinned to the foot of the fields, which only works as their last child.
    if (this.bar.parentElement !== target || (target === fields && fields.lastElementChild !== this.bar)) {
      target.append(this.bar);
    }
    // Now, not on the next frame: focus may be about to move to the next field.
    this.reserve();
    if (words !== this.announced) {
      this.announced = words;
      this.announce(words);
    }
  }

  /** Keep focused fields clear of the strip pinned over the foot of their pane:
   * the browser scrolls them above the room reserved here. */
  private reserve(): void {
    const fields = this.host.root.querySelector<HTMLElement>("#studio-inspector");
    if (!fields) return;
    if (this.bar.parentElement !== fields) {
      fields.style.removeProperty("scroll-padding-bottom");
      return;
    }
    const foot = parseFloat(getComputedStyle(fields).paddingBottom) || 0;
    const room = `${Math.ceil(this.bar.offsetHeight + foot + RING_PX)}px`;
    if (fields.style.scrollPaddingBottom === room) return;
    fields.style.scrollPaddingBottom = room;
    const focused = fields.ownerDocument.activeElement;
    if (focused && fields.contains(focused) && !this.bar.contains(focused)) focused.scrollIntoView?.({ block: "nearest" });
  }

  /** Update the Style panel. Nothing is rebuilt that has not changed. */
  render(): void {
    if (!this.host.isTee()) return;
    const logos = this.logos();
    const logo = logos.find((item) => item.index === this.selected) ?? logos[0] ?? null;
    if (logo) this.selected = logo.index;
    const kept = surfaceList(this.host.book(), this.host.key()).flatMap((item, index) => {
      const kind = frontRecordKind(item);
      if (kind === "logo") return [];
      const error = placementError(item);
      const name = (item as { id?: unknown }).id;
      const label = typeof name === "string" && name ? name : `#${index + 1}`;
      return [kind === "kept" && !error
        ? `<li>${esc(label)} on ${esc((item as ArtworkPlacement).pieceRole)}: kept from an earlier version.</li>`
        : `<li tabindex="-1" data-guidance-control="surface-${index}">${esc(label)}: ${esc(error ? placementErrorText(error) : "This artwork setting cannot be read.")}`
          + ` <button type="button" data-logo-action="discard" data-logo-index="${index}">Remove</button></li>`];
    });
    this.element.querySelector("summary")!.textContent = logos.length ? `Artwork (${logos.length} placed)` : "Artwork";
    this.update([
      ...(logo ? this.logoBlocks(logo, logos)
        : [["add", '<div class="logo-actions"><button type="button" id="logo-add" data-logo-action="add">Add logo</button></div>']] satisfies Block[]),
      ["pending", this.pendingMarkup()],
      ["kept", kept.length ? `<ul class="logo-kept">${kept.join("")}</ul>` : ""],
    ]);
  }

  private update(blocks: readonly Block[]): void {
    const document = this.element.ownerDocument;
    const focused = document.activeElement instanceof HTMLElement && this.body.contains(document.activeElement)
      ? document.activeElement : null;
    const wanted = blocks.filter(([, html]) => html !== "");
    const present = new Map([...this.body.children].map((child) => [(child as HTMLElement).dataset.block!, child]));
    for (const [key, child] of present) if (!wanted.some(([next]) => next === key)) child.remove();
    wanted.forEach(([key, html], at) => {
      let block = present.get(key);
      if (!block) {
        block = document.createElement("div");
        block.setAttribute("data-block", key);
      }
      if (this.body.children[at] !== block) this.body.insertBefore(block, this.body.children[at] ?? null);
      if (this.written.get(block) === html) return;
      this.written.set(block, html);
      this.write(block, html);
    });
    if (focused && !focused.isConnected) {
      const again = focused.id ? this.element.querySelector<HTMLElement>(`#${focused.id}`)
        : this.element.querySelector<HTMLElement>(`[data-logo-action="${focused.dataset.logoAction}"]`);
      again?.focus({ preventScroll: true });
    }
  }

  /** A number field is updated where it is, so Tab and the caret are never lost. */
  private write(block: Element, html: string): void {
    const input = block.querySelector<HTMLInputElement>("input[data-logo-field]");
    if (!input) {
      block.innerHTML = html;
      return;
    }
    const next = this.element.ownerDocument.createElement("template");
    next.innerHTML = html;
    const fresh = next.content.querySelector("input")!;
    for (const name of ["value", "aria-invalid", "data-guidance-control"]) {
      if (fresh.hasAttribute(name)) input.setAttribute(name, fresh.getAttribute(name)!);
      else input.removeAttribute(name);
    }
    input.value = fresh.getAttribute("value")!;
    block.querySelector(".logo-error")!.textContent = next.content.querySelector(".logo-error")!.textContent;
  }

  private onClick(event: Event): void {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-logo-action]");
    if (!button) return;
    const action = button.dataset.logoAction!;
    if (action !== "discard" && button.dataset.logoIndex !== undefined) this.selected = Number(button.dataset.logoIndex);
    const logo = this.current();
    if (action === "add" || action === "replace") {
      this.pickerIntent = this.intentFor(action === "replace" ? logo : null);
      this.picker.value = "";
      this.picker.click();
    } else if (action === "place") void this.place();
    else if (action === "cancel") {
      this.clearPending();
      this.fileMessage = "";
      this.render();
      this.element.querySelector<HTMLElement>("#logo-add, [data-logo-action=replace]")?.focus();
    } else if (action === "discard") this.remove(Number(button.dataset.logoIndex));
    else if (logo) {
      if (action === "remove") this.remove(logo.index);
      else if (action === "level") {
        this.apply(logo, { ...logo.placement, rotationDeg: 0 });
        this.focusLogo();
      } else if (action === "move" || action === "fit") {
        const next = this.refusal(this.host.outputFront().front, logo.placement)?.[action];
        // The button goes with the warning it fixed.
        if (next) { this.apply(logo, next); this.focusLogo(); }
      }
    }
  }

  /** A file dropped on the section adds the logo, or replaces the selected one. */
  private onDrop(event: DragEvent): void {
    event.preventDefault();
    const files = event.dataTransfer?.files;
    if (!files?.length) return;
    if (files.length > 1) {
      this.fileMessage = "Choose one artwork file at a time.";
      this.render();
      return;
    }
    void this.choose(files[0]!, this.intentFor(this.current()));
  }

  private onInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    if (target.id !== "logo-new-width" || !this.pending) return;
    const { ink } = this.pending.measured;
    const width = Number(target.value);
    this.element.querySelector("#logo-new-height")!.textContent = width > 0 && width <= 60
      ? `Height ${cm1(width * ink.h / ink.w)} cm` : "";
  }

  private onChange(event: Event): void {
    const target = event.target as HTMLInputElement;
    if (target === this.picker) {
      const file = target.files?.[0];
      const intent = this.pickerIntent ?? this.intentFor(null);
      this.pickerIntent = null;
      if (file && intent !== false) void this.choose(file, intent);
      return;
    }
    if (target.id === "logo-keep") { this.keepShape = target.checked; return; }
    if (target.id === "logo-select") {
      this.selected = Number(target.value);
      this.refused = null;
      this.host.redraw();
      return;
    }
    const field = target.dataset.logoField as FieldId | undefined;
    if (field) this.commitField(field, target.value);
  }

  private onFieldKey(event: KeyboardEvent): void {
    const target = event.target as HTMLInputElement;
    if (event.key !== "Enter") return;
    if (target.id === "logo-new-width") { event.preventDefault(); void this.place(); }
    else if (target.dataset.logoField) { event.preventDefault(); this.commitField(target.dataset.logoField as FieldId, target.value); }
  }

  private commitField(field: FieldId, text: string): void {
    const logo = this.current();
    if (!logo) return;
    const limits = FIELDS[field];
    const value = text.trim() === "" ? NaN : Number(text.trim().replace(",", "."));
    if (!Number.isFinite(value) || value <= limits.min || value > limits.max) {
      this.refused = { field, text };
      this.render();
      return;
    }
    const p = logo.placement;
    const shown = { width: p.widthCm, height: p.heightCm, down: p.downCm, across: p.acrossCm }[field];
    if (cm1(value) === cm1(shown)) {
      if (this.refused) { this.refused = null; this.render(); }
      return;
    }
    const entered = tenth(value);
    const ratio = p.heightCm / p.widthCm;
    this.apply(logo, field === "down" ? { ...p, downCm: entered }
      : field === "across" ? { ...p, acrossCm: entered }
        : field === "width" ? { ...p, widthCm: entered, heightCm: this.keepShape ? entered * ratio : p.heightCm }
          : { ...p, heightCm: entered, widthCm: this.keepShape ? entered / ratio : p.widthCm });
  }

  /* ── The logo on the garment ───────────────────────────────────────── */

  /** Focus the first of these that is on screen. A browser refuses focus to
   * what is not displayed, as the drawing or the panel is at one-pane widths. */
  private focusFirst(...selectors: string[]): void {
    for (const selector of selectors) {
      const element = this.host.root.querySelector<HTMLElement>(selector);
      if (!element) continue;
      element.focus({ preventScroll: selector.startsWith("[data-logo-mark") });
      if (element.ownerDocument.activeElement === element) return;
    }
  }

  /** The logo on the drawing, or the nearest control that is displayed. */
  focusLogo(): void {
    this.focusFirst(`[data-logo-mark="${this.selected}"]`, "#logo-width", "[data-logo-action=level]",
      "[data-logo-action=replace]", "#logo-add", "#narrow-workspace-toggle");
  }

  /** Draw the logos on the assembled front figure. */
  draw(canvas: HTMLElement): void {
    const figure = canvas.querySelector<SVGGElement>("#garment-host svg > g[transform]");
    const front = this.host.sampleFront();
    const logos = this.logos();
    if (!figure || !front) return;
    if (logos.length === 0) {
      if (this.host.isTee() && this.host.promptOnGarment?.()) this.drawPrompt(figure, front);
      return;
    }
    const area = this.areaOf(front);
    const refocus = this.element.ownerDocument.activeElement?.getAttribute("data-logo-mark");
    const layer = this.element.ownerDocument.createElementNS(SVG, "g") as SVGGElement;
    layer.setAttribute("data-logo-layer", "");
    layer.setAttribute("transform", `translate(0 ${area.neckY})`);
    const selected = this.current()!.index;
    for (const logo of [...logos].sort((a, b) => a.record.zOrder - b.record.zOrder)) {
      layer.append(this.mark(logo, area, logo.index === selected));
    }
    figure.append(layer);
    if (refocus !== null && refocus !== undefined) {
      layer.querySelector<SVGGElement>(`[data-logo-mark="${refocus}"]`)?.focus({ preventScroll: true });
    }
  }

  /** Keep SVG labels readable in screen pixels without moving garment geometry. */
  sizeCanvasLabels(svg: SVGSVGElement): void {
    const label = svg.querySelector<SVGTextElement>(".logo-prompt-text, .logo-dim");
    const matrix = label?.getScreenCTM?.();
    if (!matrix) return;
    const scale = Math.hypot(matrix.c, matrix.d);
    if (scale > 0) svg.style.setProperty("--logo-label-min", `${12.01 / scale}px`);
  }

  /** Before any logo: the place the first one lands by default, and 10 cm in the garment's own scale. */
  private drawPrompt(figure: SVGGElement, front: Piece): void {
    const document = this.element.ownerDocument;
    const make = (name: string, attributes: Record<string, string | number>, text?: string): SVGElement => {
      const element = document.createElementNS(SVG, name) as SVGElement;
      for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
      if (text !== undefined) element.textContent = text;
      return element;
    };
    const layer = make("g", { "data-logo-layer": "", "data-logo-prompt-layer": "", transform: `translate(0 ${this.areaOf(front).neckY})` });
    // Centred, 7.5 cm below the neck seam, where "Add logo" puts the first mark.
    const frame = { x: -PROMPT.width / 2, y: PROMPT.down, width: PROMPT.width, height: PROMPT.height };
    const add = make("g", { "data-logo-prompt": "", tabindex: 0, role: "button", "aria-label": "Add your logo", class: "logo-prompt" });
    add.append(make("rect", { ...frame, class: "logo-prompt-halo" }),
      make("rect", { ...frame, class: "logo-prompt-frame" }),
      make("text", { x: 0, y: PROMPT.down + PROMPT.height / 2 + 0.85, class: "logo-prompt-text", "text-anchor": "middle" }, "Add your logo"));
    const open = (): void => {
      this.pickerIntent = this.intentFor(null);
      this.picker.value = "";
      this.picker.click();
    };
    add.addEventListener("click", open);
    add.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      open();
    });
    const y = PROMPT.down + PROMPT.height + 3.5;
    const bar = `M-5 ${y}H5M-5 ${y - 0.6}v1.2M5 ${y - 0.6}v1.2`;
    layer.append(add,
      make("path", { d: bar, class: "logo-halo" }), make("path", { d: bar, class: "logo-line" }),
      make("text", { x: 0, y: y + 3, class: "logo-prompt-text", "text-anchor": "middle", "data-logo-scale": "" }, "10 cm"));
    figure.append(layer);
  }

  private mark(logo: LogoEntry, area: PrintArea, selected: boolean): SVGGElement {
    const document = this.element.ownerDocument;
    const make = (name: string, attributes: Record<string, string | number>): SVGElement => {
      const element = document.createElementNS(SVG, name) as SVGElement;
      for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
      return element;
    };
    const group = make("g", {
      "data-logo-mark": logo.index, tabindex: 0, role: "button",
      class: selected ? "logo-mark logo-selected" : "logo-mark",
    }) as SVGGElement;
    this.paint(group, make, logo.placement, logo.asset, area, selected);
    group.addEventListener("keydown", (event) => this.onMarkKey(event as KeyboardEvent, logo.index));
    group.addEventListener("pointerdown", (event) => this.onPointerDown(event as PointerEvent, logo.index, group));
    group.addEventListener("pointermove", (event) => this.onPointerMove(event as PointerEvent, area, make));
    group.addEventListener("pointerup", () => this.onPointerUp());
    group.addEventListener("pointercancel", () => { this.drag = null; this.host.redraw(); });
    group.addEventListener("focus", () => {
      if (this.selected === logo.index) return;
      this.selected = logo.index;
      this.host.redraw();
      this.focusLogo();
    });
    return group;
  }

  private paint(
    group: SVGGElement, make: (name: string, attributes: Record<string, string | number>) => SVGElement,
    p: LogoPlacement, asset: Asset | null, area: PrintArea, selected: boolean,
  ): void {
    const result = checkPlacement(area, p);
    const corners = markCorners(p);
    const points = corners.map((c) => `${c.x},${c.y}`).join(" ");
    const box = fileBox(p);
    const at = makerNumbers(p);
    const parts: SVGElement[] = [];
    if (asset?.url) {
      parts.push(make("image", {
        href: asset.url, x: box.left, y: box.top, width: box.width, height: box.height, preserveAspectRatio: "none",
        ...(p.rotationDeg % 360 === 0 ? {} : { transform: `rotate(${p.rotationDeg} ${box.left + box.width / 2} ${box.top + box.height / 2})` }),
      }));
    }
    parts.push(make("polygon", { points, class: `logo-frame-halo${result.ok ? "" : " logo-bad"}` }));
    parts.push(make("polygon", {
      points, class: `logo-frame${result.ok ? "" : " logo-bad"}${asset?.url ? "" : " logo-empty"}`,
    }));
    if (!asset?.url) {
      const label = make("text", { x: at.acrossCm, y: p.downCm + p.heightCm / 2, class: "logo-dim", "text-anchor": "middle" });
      label.textContent = asset?.state === "loading" ? "Checking image…" : "Image missing";
      parts.push(label);
    }
    if (selected) {
      const bottom = Math.max(...corners.map((c) => c.y));
      const left = Math.min(...corners.map((c) => c.x));
      const x = Math.abs(at.acrossCm) < 0.05 ? left - 1.2 : 0;
      parts.push(make("circle", { cx: 0, cy: 0, r: 0.45, class: "logo-origin" }));
      parts.push(make("path", { d: `M${x} 0V${at.downCm}M${x - 0.4} 0h.8M${x - 0.4} ${at.downCm}h.8`, class: "logo-line" }));
      const down = make("text", { x: x - 0.5, y: at.downCm / 2 + 0.5, class: "logo-dim", "text-anchor": "end" });
      down.textContent = `${cm1(at.downCm)} cm`;
      parts.push(down);
      if (Math.abs(at.acrossCm) >= 0.05) {
        parts.push(make("path", { d: `M0 ${bottom + 2.6}H${at.acrossCm}M0 ${bottom + 2.2}v.8M${at.acrossCm} ${bottom}v3`, class: "logo-line" }));
        const across = make("text", { x: at.acrossCm / 2, y: bottom + 4.2, class: "logo-dim logo-dim-across", "text-anchor": "middle" });
        across.textContent = `${cm1(Math.abs(at.acrossCm))} cm`;
        parts.push(across);
      }
      const size = make("text", { x: at.acrossCm, y: bottom + 1.5, class: "logo-dim logo-dim-below", "text-anchor": "middle" });
      size.textContent = `${cm1(p.widthCm)} × ${cm1(p.heightCm)} cm`;
      parts.push(size);
      if (p.rotationDeg % 360 === 0) {
        for (const [name, corner] of ["nw", "ne", "se", "sw"].map((n, i) => [n, corners[i]!] as const)) {
          parts.push(make("rect", { x: corner.x - 0.6, y: corner.y - 0.6, width: 1.2, height: 1.2, class: "logo-handle", "data-logo-handle": name }));
        }
      }
    }
    if (!result.ok) parts.push(make("line", { x1: result.from.x, y1: result.from.y, x2: result.to.x, y2: result.to.y, class: "logo-conflict" }));
    group.setAttribute("aria-label", `Logo ${placementWords(p)}. ${result.ok ? "Inside the print area." : clearanceText(result)}`);
    group.replaceChildren(...parts);
  }

  private onMarkKey(event: KeyboardEvent, index: number): void {
    const logo = this.logos().find((item) => item.index === index);
    if (!logo || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      this.remove(index);
      return;
    }
    const p = logo.placement;
    if (p.rotationDeg % 360 !== 0) return;
    const step = event.shiftKey ? 0.1 : 0.5;
    const grow = (delta: number): LogoPlacement => {
      const widthCm = Math.max(0.5, tenth(p.widthCm + delta));
      return { ...p, widthCm, heightCm: this.keepShape ? widthCm * (p.heightCm / p.widthCm) : p.heightCm };
    };
    const next = event.key === "ArrowLeft" ? { ...p, acrossCm: tenth(p.acrossCm - step) }
      : event.key === "ArrowRight" ? { ...p, acrossCm: tenth(p.acrossCm + step) }
        : event.key === "ArrowUp" ? { ...p, downCm: tenth(p.downCm - step) }
          : event.key === "ArrowDown" ? { ...p, downCm: tenth(p.downCm + step) }
            : event.key === "+" || event.key === "=" ? grow(0.5)
              : event.key === "-" || event.key === "_" ? grow(-0.5) : null;
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    this.selected = index;
    // A burst of keys is one Undo step; a pause ends it.
    clearTimeout(this.keyTimer);
    this.keyTimer = window.setTimeout(() => this.host.endGesture(), 800);
    this.apply(logo, next, KEY_GESTURE);
    this.focusLogo();
  }

  private point(event: PointerEvent, group: SVGGElement): { x: number; y: number } | null {
    const matrix = group.getScreenCTM?.();
    if (!matrix) return null;
    const inverse = matrix.inverse();
    return {
      x: inverse.a * event.clientX + inverse.c * event.clientY + inverse.e,
      y: inverse.b * event.clientX + inverse.d * event.clientY + inverse.f,
    };
  }

  private onPointerDown(event: PointerEvent, index: number, group: SVGGElement): void {
    const logo = this.logos().find((item) => item.index === index);
    const start = this.point(event, group);
    if (!logo || !start || event.button > 0) return;
    event.preventDefault();
    event.stopPropagation();
    this.host.endGesture();
    this.selected = index;
    const mode = (event.target as Element).getAttribute("data-logo-handle") ?? "move";
    if (logo.placement.rotationDeg % 360 !== 0) { group.focus({ preventScroll: true }); this.host.redraw(); return; }
    this.drag = { index, mode, start, from: logo.placement, next: logo.placement, group };
    group.setPointerCapture?.(event.pointerId);
    group.focus({ preventScroll: true });
  }

  private onPointerMove(
    event: PointerEvent, area: PrintArea, make: (name: string, attributes: Record<string, string | number>) => SVGElement,
  ): void {
    const drag = this.drag;
    if (!drag) return;
    const at = this.point(event, drag.group);
    if (!at) return;
    const dx = at.x - drag.start.x;
    const dy = at.y - drag.start.y;
    const from = drag.from;
    let next: LogoPlacement;
    if (drag.mode === "move") {
      let acrossCm = tenth(from.acrossCm + dx);
      if (!event.altKey && Math.abs(acrossCm) < SNAP_CM) acrossCm = 0;
      next = { ...from, acrossCm, downCm: tenth(from.downCm + dy) };
    } else {
      // The opposite corner stays put.
      const west = drag.mode.includes("w");
      const north = drag.mode.includes("n");
      const fixedX = from.acrossCm + (west ? from.widthCm / 2 : -from.widthCm / 2);
      const fixedY = from.downCm + (north ? from.heightCm : 0);
      const ratio = from.heightCm / from.widthCm;
      let width = Math.max(0.5, from.widthCm + (west ? -dx : dx));
      let height = Math.max(0.5, from.heightCm + (north ? -dy : dy));
      if (this.keepShape) width = Math.max(width, height / ratio);
      width = Math.min(60, tenth(width));
      height = this.keepShape ? width * ratio : Math.min(60, tenth(height));
      next = {
        ...from, widthCm: width, heightCm: height,
        acrossCm: fixedX + (west ? -width / 2 : width / 2), downCm: north ? fixedY - height : fixedY,
      };
    }
    drag.next = next;
    const logo = this.logos().find((item) => item.index === drag.index);
    this.paint(drag.group, make, next, logo?.asset ?? null, area, true);
  }

  private onPointerUp(): void {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    const logo = this.logos().find((item) => item.index === drag.index);
    const moved = drag.next.acrossCm !== drag.from.acrossCm || drag.next.downCm !== drag.from.downCm
      || drag.next.widthCm !== drag.from.widthCm || drag.next.heightCm !== drag.from.heightCm;
    if (logo && moved) this.apply(logo, drag.next);
    else this.host.redraw();
    this.focusLogo();
  }
}
