// The images an artwork print sheet carries. Each placement's image is read from where the design keeps it (the
// local artwork store, or the bundled catalog) and handed to the sheet as a data address, so the sheet is one
// self-contained file. An image that cannot be read is named with the reason; it is never silently left out.

import type { ArtworkPlacement } from "./placement";

export type SheetImage =
  | { readonly ok: true; readonly dataUri: string }
  | { readonly ok: false; readonly reason: string };

export interface SheetImageSources {
  /** The bytes of a local asset, or null when the store has no such file. */
  readonly local: (assetId: string) => Promise<Blob | null>;
  /** The bundled image for a built-in id, or null when it is no longer in the catalog. */
  readonly builtinUrl: (assetId: string) => string | null;
  readonly fetchBlob: (url: string) => Promise<Blob>;
}

const toDataUri = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error ?? new Error("The image could not be read."));
  reader.readAsDataURL(blob);
});

/** One entry per distinct asset the placements name. */
export async function sheetImages(
  placements: readonly ArtworkPlacement[], sources: SheetImageSources,
): Promise<ReadonlyMap<string, SheetImage>> {
  const ids = [...new Set(placements.flatMap((p) => typeof p?.assetId === "string" ? [p.assetId] : []))];
  const entries = await Promise.all(ids.map(async (id): Promise<readonly [string, SheetImage]> => {
    try {
      let blob: Blob | null;
      if (id.startsWith("builtin-")) {
        const url = sources.builtinUrl(id);
        if (!url) return [id, { ok: false, reason: "this bundled image is no longer available" }];
        blob = await sources.fetchBlob(url);
      } else {
        blob = await sources.local(id);
      }
      if (!blob) return [id, { ok: false, reason: "the file is missing from this device; add it again" }];
      return [id, { ok: true, dataUri: await toDataUri(blob) }];
    } catch (error) {
      return [id, { ok: false, reason: error instanceof Error && error.message ? error.message : "the image could not be read" }];
    }
  }));
  return new Map(entries);
}
