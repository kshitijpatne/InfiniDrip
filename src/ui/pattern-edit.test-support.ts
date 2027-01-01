// Opens the shared pattern edit surface the way a person does: pick the Fit step, leave the assembled
// preview, choose a pattern piece and show Pattern. The edit panel and handles are then on the drawing.
export function openPatternEdit(root: HTMLElement, piece = "front"): void {
  root.querySelector<HTMLElement>("#welcome-skip")?.click();
  root.querySelector<HTMLElement>("#journey-step-fit")?.click();
  root.querySelector<HTMLElement>("#assembled-preview-toggle")?.click();
  const key = root.querySelector<HTMLElement>(`#pattern-annotation-key [data-pattern-piece-name="${piece}"]`)
    ?? root.querySelector<HTMLElement>("#pattern-annotation-key [data-pattern-piece-name]");
  key?.click();
  root.querySelector<HTMLElement>("#view-pattern")?.click();
}
