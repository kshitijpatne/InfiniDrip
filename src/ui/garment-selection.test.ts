// @vitest-environment jsdom
import { expect, it } from "vitest";
import { mount, clickId } from "./app.test-support";

it("keeps selected garment colours consistent after selection, undo and loading the saved workspace", () => {
  localStorage.clear();
  const root = mount();
  const selected = () => root.querySelector<HTMLButtonElement>('.garment-card[aria-pressed="true"]')!;
  clickId(root, "garment-fitted");
  expect(selected().id).toBe("garment-fitted");
  expect(selected().style.background).toBe("var(--ui-accent-tint)");
  expect(selected().style.color).toBe("var(--ui-ink)");
  clickId(root, "save-pattern");
  clickId(root, "garment-tee");
  clickId(root, "undo-pattern");
  expect(selected().id).toBe("garment-fitted");
  expect(selected().style.background).toBe("var(--ui-accent-tint)");
  clickId(root, "garment-tee");
  clickId(root, "load-pattern");
  clickId(root, "workspace-confirm-accept");
  expect(selected().id).toBe("garment-fitted");
  expect(selected().style.background).toBe("var(--ui-accent-tint)");
  expect(selected().style.color).toBe("var(--ui-ink)");
});
