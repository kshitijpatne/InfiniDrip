import { describe, expect, it } from "vitest";
import { BRAND_PROFILE_RECORD_VERSION, type BrandProfileRecord } from "./brand-profile-records";
import { renderBrandProfileEditor, type BrandProfileEditorModel } from "./brand-profile-editor";

const COLOR_ID = "a1111111-1111-4111-8111-000000000001";
const ASSET_ID = "local-11111111111141118111000000000001-png";

const emptyProfile: BrandProfileRecord = {
  schemaVersion: BRAND_PROFILE_RECORD_VERSION,
  colors: [],
  artworkAssetIds: [],
  rules: [],
};

const completeProfile: BrandProfileRecord = {
  schemaVersion: BRAND_PROFILE_RECORD_VERSION,
  colors: [{ id: COLOR_ID, name: "Navy & <ink>", hex: "#112233" }],
  artworkAssetIds: [ASSET_ID],
  rules: [{
    id: "a2222222-2222-4222-8222-000000000002",
    scope: "supplier",
    kind: "supplier-constraint",
    description: "Ask vendor <before> color approval & keep text literal.",
  }],
};

function model(overrides: Partial<BrandProfileEditorModel> = {}): BrandProfileEditorModel {
  return {
    profile: emptyProfile,
    savedColors: [],
    assignments: [],
    missingArtworkIds: [],
    stagedArtworkNames: [],
    selectedColorId: "",
    selectedAssignmentId: "",
    validationError: null,
    applyBlockedReason: null,
    artworkAvailable: true,
    disabled: false,
    dirty: false,
    ...overrides,
  };
}

describe("Brand Profile editor rendering", () => {
  it("renders escaped user-authored values and labels files as staged until explicit save", () => {
    const html = renderBrandProfileEditor(model({
      profile: completeProfile,
      missingArtworkIds: null,
      stagedArtworkNames: ["logo&mark.png"],
      dirty: true,
    }));

    expect(html).toContain("Brand Profile");
    expect(html).toContain("Navy &amp; &lt;ink&gt;");
    expect(html).toContain("Ask vendor &lt;before&gt; color approval &amp; keep text literal.");
    expect(html).toContain("Checking artwork files on this device");
    expect(html).toContain("Checking this device…");
    expect(html).toContain("Added when you save Brand Profile: logo&amp;mark.png");
    expect(html).toContain("Palette, artwork and guidance for this project, saved on this device.");
    expect(html).toContain("Guidance is kept as written. Designs are not checked against it.");
    expect(html).toContain("A palette color is a design value, not a verified dye or supplier match.");
    expect(html).toContain("Apply changes only the unsaved Tech Pack draft; save the tech-pack revision to keep it.");
    expect(html).toContain("<option value=\"supplier\" selected>Supplier</option>");
    expect(html).toContain("<option value=\"supplier-constraint\" selected>Supplier constraint</option>");
    expect(html).toContain("Guidance text<textarea");
    expect(html).not.toMatch(/User-authored|Local artwork|interpreted/);
    expect(html).toContain("data-brand-profile-action=\"save-profile\" disabled");
  });

  it("shows an exact differing field and enables only the selected manual apply action", () => {
    const html = renderBrandProfileEditor(model({
      profile: completeProfile,
      savedColors: completeProfile.colors,
      assignments: [{ id: "assignment-1", label: "Spring · Shell · Cotton", fieldId: "assignment.assignment-1.color", color: null }],
      selectedColorId: COLOR_ID,
      selectedAssignmentId: "assignment-1",
      applyBlockedReason: null,
    }));

    expect(html).toContain("All artwork files are on this device.");
    expect(html).toContain("On this device");
    expect(html).toContain("Navy &amp; &lt;ink&gt; (#112233) differs from assignment.assignment-1.color (empty)");
    expect(html).toContain("Apply will update this pending field only.");
    expect(html).toContain("data-brand-profile-action=\"apply-color\">");
    expect(html).toContain("Tech Pack colorway field");
  });

  it("blocks profile and color saves for missing local artwork and disabled storage", () => {
    const html = renderBrandProfileEditor(model({
      profile: completeProfile,
      savedColors: completeProfile.colors,
      assignments: [{ id: "assignment-1", label: "Spring", fieldId: "assignment.assignment-1.color", color: "#FFFFFF" }],
      missingArtworkIds: [ASSET_ID],
      selectedColorId: COLOR_ID,
      selectedAssignmentId: "assignment-1",
      applyBlockedReason: "Resolve or remove missing local artwork references before applying a color.",
      artworkAvailable: false,
      dirty: true,
    }));

    expect(html).toContain("1 artwork file(s) are missing from this device");
    expect(html).toContain("Missing from this device");
    expect(html).toContain("Remove missing reference");
    expect(html).toContain("accept=\"image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg\" disabled");
    expect(html).toContain("data-brand-profile-action=\"apply-color\" disabled");
    expect(html).toContain("data-brand-profile-action=\"save-profile\" disabled");
  });

  it("associates an invalid hex correction with only its palette row", () => {
    const secondColorId = "a1111111-1111-4111-8111-000000000002";
    const html = renderBrandProfileEditor(model({
      profile: { ...completeProfile, colors: [
        { ...completeProfile.colors[0]!, hex: "#123" },
        { id: secondColorId, name: "Forest", hex: "#445566" },
      ] },
      validationError: "brandProfile.colors[0].hex: enter a six-digit hex color.",
      dirty: true,
    }));
    const firstStart = html.indexOf('data-brand-profile-color-row="' + COLOR_ID + '"');
    const secondStart = html.indexOf('data-brand-profile-color-row="' + secondColorId + '"');
    const firstRow = html.slice(firstStart, html.indexOf("</li>", firstStart));
    const secondRow = html.slice(secondStart, html.indexOf("</li>", secondStart));

    const hexLabelStart = firstRow.indexOf("<label>Hex color");
    const hexLabelEnd = firstRow.indexOf("</label>", hexLabelStart);
    const hexLabel = firstRow.slice(hexLabelStart, hexLabelEnd);
    const describedBy = 'aria-describedby="brand-profile-color-' + COLOR_ID + '-hex-error">';
    const errorMarkup = '<span id="brand-profile-color-' + COLOR_ID + '-hex-error" data-brand-profile-color-error="' + COLOR_ID + '" role="alert">Enter a six-digit hex color, such as #2A4B6C.</span>';
    const inputEnd = hexLabel.indexOf(describedBy) + describedBy.length;
    const errorStart = hexLabel.indexOf(errorMarkup);
    expect(hexLabel).toContain('value="#123" aria-invalid="true" ' + describedBy);
    expect(hexLabelStart).toBeGreaterThanOrEqual(0);
    expect(hexLabelEnd).toBeGreaterThan(hexLabelStart);
    expect(errorStart).toBe(inputEnd);
    expect(secondRow).toContain('value="#445566"');
    expect(secondRow).not.toContain("aria-invalid");
    expect(html).not.toContain("brandProfile.colors[0].hex");
    expect(html).toContain('data-brand-profile-action="save-profile" disabled');
  });

  it("reports an already-matching field and preserves invalid and busy state", () => {
    const html = renderBrandProfileEditor(model({
      profile: completeProfile,
      savedColors: completeProfile.colors,
      assignments: [{ id: "assignment-1", label: "Spring", fieldId: "assignment.assignment-1.color", color: "#112233" }],
      selectedColorId: COLOR_ID,
      selectedAssignmentId: "assignment-1",
      validationError: "brandProfile.colors[0].hex: enter a six-digit hex color.",
      disabled: true,
      dirty: false,
    }));

    expect(html).toContain("Navy &amp; &lt;ink&gt; already matches assignment.assignment-1.color.");
    expect(html).toContain("data-brand-profile-action=\"apply-color\" disabled");
    expect(html).toContain("Enter a six-digit hex color, such as #2A4B6C.");
    expect(html).not.toContain("brandProfile.colors[0].hex");
    expect(html).toContain("data-brand-profile-action=\"discard-profile\" disabled");
  });
});
