import { describe, expect, it } from "vitest";
import {
  approveGradePlan,
  configureGradePlan,
  createGradePlanDraft,
  reviewGradePlan,
  setGradePlanDelta,
  type GradePlanBaseBinding,
  type GradePlanRecord,
} from "./grade-plan";
import { gradePlanPanelMarkup, type GradePlanPanelModel } from "./grade-plan-panel";

const time = "2026-09-24T16:00:00.000Z";
const binding: GradePlanBaseBinding = {
  projectId: "b53a1a03-ea2e-4c4f-82dc-14ac86a29895",
  styleId: "e8ff457f-982e-4b50-a12b-74bc5cc8fdd4",
  recipeId: "tee",
  revisionHeadId: "5d4f7fb2-fb7e-4ed1-85bc-4899ebd9a129",
  captureRevision: 1,
  fingerprint: "a".repeat(64),
};
const target = { targetId: "measurement.chest", kind: "measurement" as const, label: "Chest", unit: "cm", baseValue: 96 };

function completePlan(): GradePlanRecord {
  const created = createGradePlanDraft(binding, [target], time);
  if (!created.ok) throw new Error(created.errors.join("; "));
  const configured = configureGradePlan(created.value, {
    basis: {
      kind: "population-source", population: "Adult population", sourceName: "Pattern source",
      sourceVersion: "2026", sourceScope: "Digital base sizes only",
    },
    declaredRange: "S to L; no extended sizes",
    baseSizeLabel: "M",
    sizes: [{ label: "S", position: -1 }, { label: "M", position: 0 }, { label: "L", position: 1 }],
    exceptions: [],
  }, time);
  if (!configured.ok) throw new Error(configured.errors.join("; "));
  const small = setGradePlanDelta(configured.value, target.targetId, "S", -2, time);
  if (!small.ok) throw new Error(small.errors.join("; "));
  const large = setGradePlanDelta(small.value, target.targetId, "L", 2, time);
  if (!large.ok) throw new Error(large.errors.join("; "));
  const reviewed = reviewGradePlan(large.value, [target.targetId], binding, time);
  if (!reviewed.ok) throw new Error(reviewed.errors.join("; "));
  const approved = approveGradePlan(reviewed.value, [target.targetId], binding, time);
  if (!approved.ok) throw new Error(approved.errors.join("; "));
  return approved.value;
}

function model(plan: GradePlanRecord | null, updates: Partial<GradePlanPanelModel> = {}): GradePlanPanelModel {
  return {
    recipeLabel: "Woven tee",
    plan,
    stale: false,
    canCreate: false,
    createBlocker: null,
    message: null,
    ...updates,
  };
}

describe("grade-plan panel markup", () => {
  it("explains an empty plan and keeps creation blocked until prerequisites exist", () => {
    const blocked = gradePlanPanelMarkup(model(null, {
      createBlocker: "Save a measurement capture first.",
      canCreate: false,
    }));
    expect(blocked).toContain("There is no size plan for this Woven tee style yet.");
    expect(blocked).toContain("Save a measurement capture first.");
    expect(blocked).toContain("data-grade-plan-action=\"create\" disabled");

    const ready = gradePlanPanelMarkup(model(null, { canCreate: true }));
    expect(ready).toContain("data-grade-plan-action=\"create\"");
    expect(ready).not.toContain("data-grade-plan-action=\"create\" disabled");
  });

  it("shows a failed first-plan write when no record exists yet", () => {
    const html = gradePlanPanelMarkup(model(null, { canCreate: true, message: "Local grade-plan storage is unavailable." }));
    expect(html).toContain('<p role="status">Local grade-plan storage is unavailable.</p>');
  });

  it("renders an unfinished digital rule, missing deltas, and size exceptions", () => {
    const source = completePlan();
    const draft: GradePlanRecord = {
      ...source,
      basis: { kind: "user-authored-digital-rule", decision: "Design-led", digitalRange: "S–L" },
      baseSizeLabel: null,
      status: "draft",
      reviewedAt: null,
      approvedAt: null,
      targets: [{ ...source.targets[0]!, deltas: [
        { sizeLabel: "S", deltaFromBase: null },
        { sizeLabel: "M", deltaFromBase: 0 },
        { sizeLabel: "L", deltaFromBase: null },
      ] }],
      exceptions: [{ targetId: target.targetId, sizeLabel: "L", reason: "Not used in this size" }],
    };
    const html = gradePlanPanelMarkup(model(draft));

    expect(html).toContain("Scroll sideways to see every size.");
    expect(html).toContain('role="region" aria-label="Size plan: measurements by size" tabindex="0"');
    expect(html).toContain('data-grade-plan-basis-fields="population-source" hidden');
    expect(html).toContain('data-grade-plan-basis-fields="user-authored-digital-rule">');
    expect(html).toContain('data-grade-plan-decision maxlength="240" value="Design-led"');
    expect(html).toContain('data-grade-plan-base-size maxlength="48" value=""');
    expect(html).toContain('data-grade-plan-exception data-target-id="measurement.chest" data-size-label="L" checked');
    expect(html).toContain('Reason for L <textarea data-grade-plan-exception-reason data-target-id="measurement.chest" data-size-label="L" maxlength="240">Not used in this size');
    expect(html).toContain('data-grade-plan-delta data-target-id="measurement.chest" data-size-label="S" value=""');

    const noBasis = gradePlanPanelMarkup(model({ ...draft, basis: null }));
    expect(noBasis).toContain('<option value="" selected>Choose a basis</option>');
  });

  it("escapes user-authored source text and exposes draft issues and editing controls", () => {
    const draft = completePlan();
    const unreviewed = { ...draft, status: "draft" as const, reviewedAt: null, approvedAt: null };
    const unsafe = { ...unreviewed, basis: {
      kind: "population-source" as const,
      population: "<script>bad()</script>", sourceName: "A & B", sourceVersion: "v1", sourceScope: "Digital",
    } };
    const markup = gradePlanPanelMarkup(model(unsafe));
    expect(markup).toContain("&lt;script&gt;bad()&lt;/script&gt;");
    expect(markup).not.toContain("<script>bad()");
    expect(markup).toContain("data-grade-plan-basis-fields=\"population-source\"");
    expect(markup).toContain("data-grade-plan-action=\"save-draft\"");
    expect(markup).toContain("data-grade-plan-action=\"review\"");
    expect(markup).toContain("Each size is checked before its files can be made.");
  });

  it("shows stale plans as unusable and offers a base refresh", () => {
    const markup = gradePlanPanelMarkup(model(completePlan(), {
      stale: true,
      message: "The current base changed.",
    }));
    expect(markup).toContain("Out of date. Refresh and approve again");
    expect(markup).toContain("The current base changed.");
    expect(markup).toContain("data-grade-plan-action=\"refresh\"");
    expect(markup).toMatch(/data-grade-plan-action="approve" disabled/);
  });

  it("distinguishes reviewed and approved states and renders explicit size changes", () => {
    const approved = completePlan();
    const reviewed: GradePlanRecord = { ...approved, status: "reviewed", approvedAt: null };
    const reviewMarkup = gradePlanPanelMarkup(model(reviewed));
    expect(reviewMarkup).toContain("Reviewed. Approve it to use it");
    expect(reviewMarkup).toContain("data-grade-plan-action=\"approve\"");

    const approvedMarkup = gradePlanPanelMarkup(model(approved));
    expect(approvedMarkup).toContain("Approved size plan");
    expect(approvedMarkup).toContain("data-grade-plan-delta");
    expect(approvedMarkup).toContain("Chest");
    expect(approvedMarkup).toContain("S change from base");
    expect(approvedMarkup).toContain("value=\"-2\"");
    expect(approvedMarkup).toContain("measurement · base 96.0 cm");
  });

  it("reads the base label at 0.1 cm while inputs and the record keep exact values", () => {
    const approved = completePlan();
    const exactBase = 16.00781059358212;
    const plan: GradePlanRecord = {
      ...approved,
      targets: [
        { ...approved.targets[0]!, baseValue: exactBase, deltas: [
          { sizeLabel: "S", deltaFromBase: -0.123456789 },
          { sizeLabel: "M", deltaFromBase: 0 },
          { sizeLabel: "L", deltaFromBase: 2.25 },
        ] },
        { ...approved.targets[0]!, targetId: "option.apex", kind: "option", label: "Apex", unit: "%", baseValue: 55.25 },
      ],
    };
    const markup = gradePlanPanelMarkup(model(plan));

    expect(markup).toContain("measurement · base 16.0 cm");
    expect(markup).not.toContain(String(exactBase));
    expect(markup).toContain('data-target-id="measurement.chest" data-size-label="S" value="-0.123456789"');
    expect(markup).toContain('data-target-id="measurement.chest" data-size-label="M" value="0" readonly');
    expect(markup).toContain('data-target-id="measurement.chest" data-size-label="L" value="2.25"');
    // A non-centimetre unit is neither converted nor rounded.
    expect(markup).toContain("option · base 55.25 %");
    expect(plan.targets[0]!.baseValue).toBe(exactBase);
  });
});
