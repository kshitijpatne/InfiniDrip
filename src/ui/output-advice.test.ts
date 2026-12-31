import { describe, expect, it, vi } from "vitest";
import { adviceRow } from "./output-advice";

describe("adviceRow", () => {
  it("shows a note that names no field with no action and nothing to set aside", () => {
    const open = vi.fn();
    const row = adviceRow({ text: "Front raglan seam (body ↔ sleeve): off by 0.9 cm" }, (field) => `Review ${field}`, open);
    expect(row.text).toBe("Front raglan seam (body ↔ sleeve): off by 0.9 cm");
    expect(row.action).toBeUndefined();
    expect(row.dismiss).toBeUndefined();
    row.run();
    expect(open).not.toHaveBeenCalled();
  });

  it("leads a note about a field to that field, and names Ease its own action", () => {
    const open = vi.fn();
    const bicep = adviceRow({ text: "Bicep is large", field: "bicep" }, (field) => `Review ${field}`, open);
    expect([bicep.action, bicep.dismiss]).toEqual(["Review bicep", "bicep"]);
    bicep.run();
    expect(open).toHaveBeenCalledWith("bicep");
    const ease = adviceRow({ text: "Ease is small", field: "ease" }, (field) => `Review ${field}`, open);
    expect(ease.action).toBe("Adjust ease");
    ease.run();
    expect(open).toHaveBeenLastCalledWith("ease");
  });
});
