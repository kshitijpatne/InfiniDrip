import "./phone-workspace.css";
import { mountPhoneReview, type PhoneReviewFile } from "./phone-review";
import type { LoadedProject } from "./project-repository";
import type { FrozenOutputManifestRecord, RevisionManifestArtifact } from "./style-revisions";

export interface PhoneWorkspaceDependencies {
  readonly notesHost?: HTMLElement;
  readonly getSnapshot: () => LoadedProject;
  readonly readArtifact: (manifestId: string, artifactId: string) => Promise<{ manifest: FrozenOutputManifestRecord; artifact: RevisionManifestArtifact }>;
  readonly onImport: () => void;
  readonly onDownload: (manifestId: string, artifactId: string) => void;
  readonly getBusy: () => boolean;
  readonly getStatus: () => string;
}

export interface PhoneWorkspaceHandle {
  readonly notesPanel?: HTMLElement;
  refresh(): void;
  dispose(): void;
}

export const PHONE_WORKSPACE_ROOT_CLASS = "phone-workspace-root";

const PREVIEW_MEDIA_TYPES = new Set(["image/svg+xml", "image/png", "image/jpeg", "image/webp"]);
const MEDIA_LABELS: ReadonlyMap<string, string> = new Map([
  ["image/svg+xml", "SVG image"],
  ["image/png", "PNG image"],
  ["image/jpeg", "JPEG image"],
  ["image/webp", "WebP image"],
  ["application/pdf", "PDF"],
  ["application/zip", "ZIP package"],
  ["image/vnd.dxf", "DXF"],
]);
const MISSING_BYTES_REASON = "The saved file is listed, but its bytes are not in this backup.";
const NO_PREVIEW_TEXT = "A preview image was not included with this saved design. Saved files are listed under Files.";
const PREVIEW_FAILED_TEXT = "The saved preview image could not be verified, so it is not shown.";
const PREVIEW_FAILED_ERROR = "The saved preview image failed its check. Your saved project is unchanged and Files remain available.";

function phoneStatus(projectStatus: string): string {
  if (projectStatus.startsWith("Construction details need attention:")
    || projectStatus.startsWith("Construction detail edit needs attention:")
    || projectStatus.startsWith("Measurement edit needs attention:")
    || projectStatus.startsWith("Measurement definition needs attention:")
    || projectStatus.startsWith("Cover and materials needs attention:")
    || projectStatus.startsWith("User-entered values require actor, time and capture/selection method")) {
    return "Technical edits need attention on desktop.";
  }
  if (projectStatus.startsWith("Unsaved changes. Save the technical specification")) {
    return "Unsaved edits on desktop. Save the tech pack there to keep them.";
  }
  return projectStatus;
}

interface FileTarget {
  readonly manifestId: string;
  readonly artifactId: string;
}

interface PreviewCandidate extends FileTarget {
  readonly key: string;
  readonly styleId: string;
  readonly filename: string;
  readonly revisionLabel: string;
  readonly sha256: string;
  readonly byteLength: number;
}

type PreviewState =
  | { readonly kind: "none" }
  | { readonly kind: "checking"; readonly candidate: PreviewCandidate }
  | { readonly kind: "shown"; readonly candidate: PreviewCandidate }
  | { readonly kind: "failed" };

interface SavedView {
  readonly projectName: string;
  readonly styleName: string;
  readonly revisionLabel: string;
  readonly files: readonly PhoneReviewFile[];
  readonly targets: ReadonlyMap<string, FileTarget>;
  readonly preview: PreviewCandidate | null;
  readonly previewKey: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function hasStoredBytes(artifact: RevisionManifestArtifact | undefined): artifact is RevisionManifestArtifact {
  return artifact !== undefined && artifact.bytes instanceof Blob && artifact.bytes.size === artifact.byteLength;
}

/**
 * Reads only the selected saved style, its immutable revision rows and its
 * frozen output captures. The desktop recovery draft is deliberately ignored:
 * the phone shows what was saved, never unsaved edits.
 */
function savedView(snapshot: LoadedProject): SavedView {
  const style = snapshot.activeStyle;
  const revisions = new Map(snapshot.styleRevisions
    .filter((revision) => revision.styleId === style.id)
    .map((revision) => [revision.revisionId, revision.revisionNumber]));
  const head = style.revisionHeadId;
  const headNumber = head === null ? undefined : revisions.get(head);
  const revisionLabel = head === null ? "Not yet saved to history"
    : headNumber === undefined ? "Saved revision not in this backup" : `Revision ${headNumber}`;

  // Captures of the current head first, then newest capture first. Canonical
  // ISO timestamps order correctly as strings.
  const manifests = snapshot.exportManifests
    .filter((manifest) => manifest.styleId === style.id)
    .sort((a, b) => Number(b.revisionId === head) - Number(a.revisionId === head) || b.capturedAt.localeCompare(a.capturedAt));

  const files: PhoneReviewFile[] = [];
  const targets = new Map<string, FileTarget>();
  let preview: PreviewCandidate | null = null;
  for (const manifest of manifests) {
    const number = revisions.get(manifest.revisionId);
    const captured = `captured ${manifest.capturedAt.slice(0, 16).replace("T", " ")} UTC`;
    const capture = manifest.revisionId === head ? "current revision" : "older capture";
    const fileRevision = `${number === undefined ? "Unlisted revision" : `Revision ${number}`}, ${capture}, ${captured}`;
    for (const listed of manifest.payload.artifacts) {
      const stored = manifest.artifacts.find((artifact) => artifact.artifactId === listed.artifactId);
      const available = hasStoredBytes(stored);
      // JSON keeps the exact pair; callbacks look it up instead of splitting text.
      const id = JSON.stringify([manifest.manifestId, listed.artifactId]);
      files.push({
        id,
        label: `${MEDIA_LABELS.get(listed.mediaType) ?? listed.mediaType} · ${formatBytes(listed.byteLength)}`,
        filename: listed.displayName,
        revisionLabel: fileRevision,
        available,
        ...(available ? {} : { reason: MISSING_BYTES_REASON }),
      });
      if (!available) continue;
      targets.set(id, { manifestId: manifest.manifestId, artifactId: listed.artifactId });
      if (preview === null && PREVIEW_MEDIA_TYPES.has(stored.mediaType)) {
        preview = {
          key: JSON.stringify([style.id, head, manifest.manifestId, stored.artifactId, stored.sha256]),
          styleId: style.id,
          manifestId: manifest.manifestId,
          artifactId: stored.artifactId,
          filename: stored.displayName,
          revisionLabel: fileRevision,
          sha256: stored.sha256,
          byteLength: stored.byteLength,
        };
      }
    }
  }
  return {
    projectName: snapshot.project.name,
    styleName: style.name,
    revisionLabel,
    files,
    targets,
    preview,
    previewKey: preview?.key ?? JSON.stringify([style.id, head, null]),
  };
}

/**
 * Phone review adapter over the existing saved project. It mounts a sibling
 * host beside the desktop shell, which stays in the DOM with its own state;
 * CSS swaps which one is visible at narrow widths.
 */
export function mountPhoneWorkspace(appRoot: HTMLElement, dependencies: PhoneWorkspaceDependencies): PhoneWorkspaceHandle {
  let disposed = false;
  let generation = 0;
  let objectUrl: string | null = null;
  let view = savedView(dependencies.getSnapshot());
  let previewKey: string | null = null;
  let previewState: PreviewState = { kind: "none" };

  const host = document.createElement("div");
  host.className = "phone-workspace";
  // The line shown when the phone review opens stays; anything an operation said later is said once, on the tab it happened on.
  const baselineStatus = phoneStatus(dependencies.getStatus());
  let dismissedStatus: string | null = null;

  // The review shell detaches its listeners on dispose and forwards only ids of
  // available files in the current model, which is built with `view.targets`.
  // Live busy state is rechecked because the parent may start work between refreshes.
  const review = mountPhoneReview(host, modelFor(), {
    ...(dependencies.notesHost ? { notesHost: dependencies.notesHost } : {}),
    onImport: () => {
      // A new operation speaks for itself, even in the words the last one used.
      dismissedStatus = null;
      if (!dependencies.getBusy()) dependencies.onImport();
    },
    onSectionChange: () => {
      // What an operation said (a refused backup) stays where it happened: another tab does not carry it along.
      const said = phoneStatus(dependencies.getStatus());
      if (said !== baselineStatus) dismissedStatus = said;
      review.update(modelFor());
    },
    onDownload: (id) => {
      if (dependencies.getBusy()) return;
      const target = view.targets.get(id)!;
      // Recheck against the live snapshot: the parent may have changed project
      // or style since the last refresh.
      const snapshot = dependencies.getSnapshot();
      const stored = snapshot.exportManifests
        .find((manifest) => manifest.manifestId === target.manifestId && manifest.styleId === snapshot.activeStyle.id)
        ?.artifacts.find((artifact) => artifact.artifactId === target.artifactId);
      if (hasStoredBytes(stored)) dependencies.onDownload(target.manifestId, target.artifactId);
    },
  });

  function modelFor() {
    const status = previewState.kind === "none" ? NO_PREVIEW_TEXT
      : previewState.kind === "checking" ? "Checking the saved preview image…"
        : previewState.kind === "shown" ? `Showing saved ${previewState.candidate.filename} (${previewState.candidate.revisionLabel}).`
          : PREVIEW_FAILED_TEXT;
    const projectStatus = dependencies.getStatus();
    return {
      projectName: view.projectName,
      styleName: view.styleName,
      revisionLabel: view.revisionLabel,
      previewStatus: status,
      files: view.files,
      status: phoneStatus(projectStatus) === dismissedStatus ? "" : phoneStatus(projectStatus),
      busy: dependencies.getBusy(),
      ...(previewState.kind === "failed" ? { error: PREVIEW_FAILED_ERROR } : {}),
    };
  }

  function clearPreview(): void {
    review.previewHost.replaceChildren();
    if (objectUrl !== null) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }

  // Every source change and disposal advances the generation, so one token
  // comparison rejects both stale and late work.
  function settle(token: number, next: PreviewState): void {
    if (token !== generation) return;
    previewState = next;
    review.update(modelFor());
  }

  async function showPreview(candidate: PreviewCandidate, token: number): Promise<void> {
    try {
      const { manifest, artifact } = await dependencies.readArtifact(candidate.manifestId, candidate.artifactId);
      if (token !== generation) return;
      const live = dependencies.getSnapshot().activeStyle;
      if (manifest.manifestId !== candidate.manifestId || manifest.styleId !== candidate.styleId || live.id !== candidate.styleId
        || artifact.artifactId !== candidate.artifactId || artifact.sha256 !== candidate.sha256
        || !PREVIEW_MEDIA_TYPES.has(artifact.mediaType) || artifact.byteLength !== candidate.byteLength || !hasStoredBytes(artifact)) {
        throw new Error("Returned preview does not match the saved file.");
      }
      // An <img> never runs SVG scripts or inserts markup into this document.
      objectUrl = URL.createObjectURL(new Blob([artifact.bytes], { type: artifact.mediaType }));
      const image = document.createElement("img");
      image.className = "phone-workspace__preview-image";
      image.alt = `Saved design preview: ${candidate.filename}, ${candidate.revisionLabel}`;
      image.addEventListener("error", () => {
        if (token !== generation) return;
        clearPreview();
        settle(token, { kind: "failed" });
      }, { once: true });
      image.src = objectUrl;
      const scroll = document.createElement("div");
      scroll.className = "phone-workspace__preview-scroll";
      scroll.tabIndex = 0;
      scroll.setAttribute("role", "region");
      scroll.setAttribute("aria-label", "Saved preview; scroll to inspect when enlarged");
      scroll.append(image);
      const zoom = document.createElement("button");
      zoom.type = "button";
      zoom.className = "phone-workspace__preview-zoom";
      zoom.textContent = "Enlarge saved preview";
      zoom.setAttribute("aria-pressed", "false");
      let enlarged = false;
      zoom.addEventListener("click", () => {
        if (token !== generation) return;
        enlarged = !enlarged;
        image.style.inlineSize = enlarged ? "200%" : "100%";
        zoom.textContent = enlarged ? "Fit saved preview" : "Enlarge saved preview";
        zoom.setAttribute("aria-pressed", String(enlarged));
      });
      review.previewHost.replaceChildren(zoom, scroll);
      settle(token, { kind: "shown", candidate });
    } catch {
      settle(token, { kind: "failed" });
    }
  }

  function refresh(): void {
    if (disposed) return;
    view = savedView(dependencies.getSnapshot());
    if (view.previewKey !== previewKey) {
      previewKey = view.previewKey;
      generation += 1;
      clearPreview();
      previewState = view.preview === null ? { kind: "none" } : { kind: "checking", candidate: view.preview };
      if (view.preview !== null) void showPreview(view.preview, generation);
    }
    review.update(modelFor());
  }

  appRoot.classList.add(PHONE_WORKSPACE_ROOT_CLASS);
  appRoot.append(host);
  refresh();

  return {
    ...(review.notesPanel ? { notesPanel: review.notesPanel } : {}),
    refresh,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      generation += 1;
      clearPreview();
      review.dispose();
      host.remove();
      appRoot.classList.remove(PHONE_WORKSPACE_ROOT_CLASS);
    },
  };
}
