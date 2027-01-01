import { describe, expect, it } from "vitest";
import { editIssueDetails, editIssueSummary, groupEditIssues, listSizes, sizedIssueText, withoutInternalSize } from "./issue-groups";
import type { SemanticEditIssue } from "./semantic-edit";

const seam = (sizeLabel: string, checkName: string, detail: string): SemanticEditIssue =>
  ({ code: "stitch-invalid", sizeLabel, checkName, message: `${checkName}: ${detail}.` });

describe("issues gathered across sizes", () => {
  const issues = [
    seam("XS", "Button placket ↔ right front centre front", "off by 0.1 cm (58.4 vs 58.3 cm)"),
    seam("XS", "Buttonhole placket ↔ left front centre front", "off by 0.1 cm (58.4 vs 58.3 cm)"),
    seam("S", "Button placket ↔ right front centre front", "off by 0.1 cm (60.1 vs 60.0 cm)"),
    seam("S", "Buttonhole placket ↔ left front centre front", "off by 0.1 cm (60.1 vs 60.0 cm)"),
    seam("XL", "Button placket ↔ right front centre front", "off by 0.1 cm (65.2 vs 65.1 cm)"),
  ];

  it("groups by seam with the sizes it fails in and keeps each size's exact values", () => {
    const groups = groupEditIssues(issues);
    expect(groups.map((group) => [group.title, group.sizes])).toEqual([
      ["Button placket ↔ right front centre front", ["XS", "S", "XL"]],
      ["Buttonhole placket ↔ left front centre front", ["XS", "S"]],
    ]);
    expect(editIssueSummary(groups)).toBe("Your pattern edit needs a fix: Button placket ↔ right front centre front "
      + "(sizes XS, S and XL); Buttonhole placket ↔ left front centre front (sizes XS and S).");
    expect(editIssueDetails(groups)).toContain("Button placket ↔ right front centre front — S: off by 0.1 cm (60.1 vs 60.0 cm)");
    expect(editIssueDetails(groups)).toHaveLength(5);
  });

  it("uses the size labels it is given, such as an authored Base and Tall", () => {
    const groups = groupEditIssues([seam("Base", "Side seam", "off by 0.2 cm (1 vs 2 cm)"), seam("Tall", "Side seam", "off by 0.2 cm (3 vs 4 cm)")]);
    expect(editIssueSummary(groups)).toBe("Your pattern edit needs a fix: Side seam (sizes Base and Tall).");
  });

  it("keeps an issue that names no check as one line with its size, and says a repeat once", () => {
    const refusal: SemanticEditIssue = { code: "invalid-operation", sizeLabel: "XS", message: "An edit does not fit Jeans. Remove it." };
    const groups = groupEditIssues([refusal, refusal, { ...refusal, sizeLabel: "S", message: "Size S: the hem is gone." }]);
    expect(groups.map((group) => group.title)).toEqual(["XS: An edit does not fit Jeans. Remove it.", "Size S: the hem is gone."]);
    expect(groups.every((group) => group.rows.length === 0)).toBe(true);
    expect(sizedIssueText({ code: "invalid-source", message: "Cannot draw." })).toBe("Cannot draw.");
  });

  it("lists one size without a plural", () => {
    expect(listSizes(["XL"])).toBe("XL");
    expect(editIssueSummary(groupEditIssues([issues[4]!]))).toContain("(size XL)");
  });
});

describe("a style with its own size plan", () => {
  it("does not call the internal size by name", () => {
    const [plain, other] = withoutInternalSize([
      { code: "spec-invalid", sizeLabel: "One size", checkName: "Chest", message: "Chest cannot be measured for size One size. Undo or adjust the edit." },
      { code: "invalid-operation", sizeLabel: "XS", message: "Size XS: gone." },
    ]);
    expect(plain).toEqual({ code: "spec-invalid", checkName: "Chest", message: "Chest cannot be measured for this size. Undo or adjust the edit." });
    expect(other!.sizeLabel).toBe("XS");
  });
});
