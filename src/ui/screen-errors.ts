// What a stored-data error means to the person using Projects. The thrown
// messages stay as they are for diagnosis; only the sentence on screen changes.
// Errors are recognised by name and code, so no storage module is imported.

const UNREADABLE = "Your project could not be saved or read. Nothing was changed. Reload and try again.";

/** Thrown text → screen text, for the messages the user can act on. First match wins. */
const REWORDED: readonly (readonly [string, string])[] = [
  ["Measurement capture", "This measurement record cannot be used. Reload the page and try again."],
  ["Secure style IDs are unavailable", "This browser cannot create a new style safely. Update it, then try again."],
  ["local artwork storage is unavailable for", "Stored artwork cannot be read on this device, so the version was not saved."],
  ["Revision capture is blocked because referenced artwork", "An artwork file is missing. Add it again, then save."],
  ["Revision capture cannot verify artwork", "An artwork file could not be checked. Choose it again, then save."],
  ["source artwork captured by style revision", "Artwork in a saved version has changed or is missing. Add it again."],
  ["project disappeared", "This project is no longer on this device."],
  ["local project no longer exists", "This project is no longer on this device."],
  ["There is no active local project", "Open a project first."],
  ["before editing its tech pack", "This style is archived. Restore it before editing its technical specification."],
  ["before freezing a local share", "This style is archived. Restore it before keeping a copy to share."],
  ["before changing review state", "This style is archived. Restore it before changing its review."],
  ["A sample/QA round must target", "Choose a saved version of this style for the sample round."],
  ["A review-state change cannot edit", "Save your edits before changing the review."],
  ["cannot change its recipe", "A custom one-size style cannot change its garment."],
  ["This style has T01 data for its current recipe", "This style already has specification details for its garment. Create a separate style for a different garment."],
  ["Choose two revisions", "Choose two saved versions of this style."],
  ["selected revision is missing or failed", "This saved version could not be checked, so it was not restored."],
  ["selected revision's source artwork", "Artwork from that version has changed or is missing, so it was not restored."],
  ["frozen output capture or its artifact bytes", "The kept files could not be checked, so nothing was downloaded."],
  ["selected frozen output file", "That file is not in this kept copy."],
  ["cannot be duplicated without its source capture", "This custom style cannot be copied without its measurements."],
  ["Save the completed guided capture", "Finish and save your guided measurements before creating a custom style."],
  ["legacy data was not changed", "Local storage is unavailable. Your earlier saved work was not changed."],
];

/** Words that only mean something inside the storage code. */
const INTERNAL = /record|revision|digest|schema|payload|manifest|UUID|canonical|integrity|IndexedDB|transaction|\bT0\d|atomic|\bhead\b|JSON/i;

/** Review and share refusals, in the words on the controls. */
const SHARING: readonly (readonly [string, string])[] = [
  ["reviewer label of 1 to 120", "Type the reviewer's name (up to 120 characters)."],
  ["Tech Pack fields for this review scope", "Choose at least one field."],
  ["before starting a scoped review", "Save first."],
  ["local review time must use", "Check this device's clock, then try again."],
  ["Start review only from a saved", "Save first, then start the review."],
  ["Approve only the current saved revision", "Review the saved version before approving it."],
  ["Freeze only the current saved revision", "Approve the saved version before keeping a copy to share."],
  ["approval and immutable revision do not match", "The approval is for a different version. Start the review again."],
  ["frozen-share manifest identity", "The copy could not be kept. Try again."],
  ["production-pack section selection", "Choose the pack sections again."],
  ["frozen Tech Pack requires its ZIP and PDF", "The copy needs both the ZIP and the PDF. Make the preview again."],
  ["exceeds the 128 MiB per-file limit", "A file in the copy is missing or over 128 MB."],
];

/** The local artwork store's own messages. */
const ARTWORK_STORE = /safe local artwork ID|local artwork stor|local artwork ID|local artwork transaction|Artwork metadata, size, or type|desktop artwork store|desktop app cannot read|selected artwork bytes\.$/i;

/** The screen sentence for a project storage, backup or saved-version error;
 *  null when the error's own message is already fit to show. */
export function projectErrorText(error: unknown): string | null {
  if (!(error instanceof Error)) return null;
  const code = (error as Error & { readonly code?: string }).code;
  if (error.name === "ProductionPackError") {
    if (code === "head-mismatch") return "This pack is older than your saved version, so it is read-only.";
    if (error.message.includes("ZIP end record")) return "This is not a complete .techpack.zip file. Choose the ZIP, not the PDF.";
    return "This file is not a usable production pack. Export it again.";
  }
  if (error.name === "CanonicalJsonError") return "This saved version could not be checked, so it was not used.";
  const sharing = error.name === "Error" ? SHARING.find(([part]) => error.message.includes(part)) : undefined;
  if (sharing) return sharing[1];
  if (error.name === "Error" && ARTWORK_STORE.test(error.message)) {
    return "The image could not be saved or read on this device. Close other InfiniDrip tabs and try again.";
  }
  if (error.name === "ProjectRepositoryError") {
    if (code === "quota-exceeded") {
      return "This device is out of storage. Your last save is safe. Export a project backup or free some space, then try again.";
    }
    if (code === "blocked") return "Close other InfiniDrip tabs, then try again.";
    if (code === "unsupported-version") return "Open the latest InfiniDrip to use these projects.";
    const reworded = REWORDED.find(([part]) => error.message.includes(part));
    if (reworded) return reworded[1];
    return code === "transaction" || INTERNAL.test(error.message) ? UNREADABLE : null;
  }
  if (error.name === "ProjectPackageError") {
    if (code === "missing-asset") return "An artwork file is missing, so the backup could not be completed. Add it again, then retry.";
    if (code === "limit-exceeded") return "This backup is over the size or file limit (256 MB at most).";
    if (code === "storage") return "The backup could not be saved on this device. Nothing was changed. Try again.";
    if (code === "invalid-package") {
      return error.message.includes("during backup creation")
        ? "The backup could not be made: a saved file changed while it was being written. Try again."
        : "This file is not a usable InfiniDrip backup. Nothing was changed.";
    }
  }
  return null;
}

/** Everyday words for the specification editor's own validation messages, which
 *  were written with the internal names (POM, T01–T03, immutable revision). */
export function plainRecordText(text: string): string {
  return text
    .replace(/\bPOM definition sets?\b/g, "measurement definitions")
    .replace(/\bPOM\b/g, "measurement")
    .replace(/\bT0[123] (?=\w)/g, "")
    .replace(/\bT0[123]\b/g, "specification")
    .replace(/\btech[- ]pack\b/gi, "specification")
    .replace(/\bimmutable (style )?revision/gi, "saved version")
    .replace(/\bimmutable\b/gi, "saved")
    .replace(/\brevisions\b/g, "versions")
    .replace(/\brevision\b/g, "version");
}

/** What a review-notes failure means to the person, by its code. Messages that tell
 *  the person what to enter or choose are kept. */
export function reviewNotesErrorText(error: unknown): string | null {
  if (!(error instanceof Error) || error.name !== "ReviewNotesError") return null;
  if (/characters|1 MiB|Choose|Select|Enter/.test(error.message)) return error.message;
  const code = (error as Error & { readonly code?: string }).code;
  if (code === "quota-exceeded") return "This device is out of storage. Your notes are safe. Free some space, then try again.";
  if (code === "blocked") return "Close other InfiniDrip tabs, then try again.";
  if (code === "project-mismatch") return "These notes belong to a different project.";
  if (code === "stale") return "Your notes changed in another tab. Reload them before continuing.";
  // These codes already carry a sentence that says what happened and what to do.
  if (code !== undefined && ["unavailable", "closed", "corrupt", "not-found", "rollback-refused", "transaction"].includes(code)) {
    return error.message;
  }
  if (code === "unsupported-version") return "These notes were saved by a newer InfiniDrip. Open the latest version to use them.";
  return "This notes file cannot be used. It may be damaged or from another version.";
}
