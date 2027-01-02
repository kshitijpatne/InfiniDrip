import { describe, expect, it } from "vitest";
import { followGarmentName, untitledStyleName } from "./project-records";

describe("a style's automatic name follows its garment", () => {
  it("renames an untitled style when the garment changes", () => {
    expect(followGarmentName("Untitled tee", "tee", "woven-shirt", [])).toBe("Untitled woven shirt");
    expect(untitledStyleName("tee")).toBe("Untitled tee");
    expect(followGarmentName("Untitled woven-shirt", "woven-shirt", "tee", [])).toBe("Untitled tee");
  });
  it("never touches a name the person chose, even one that looks automatic for another garment", () => {
    expect(followGarmentName("Summer tee", "tee", "woven-shirt", [])).toBe("Summer tee");
    expect(followGarmentName("Untitled trouser", "tee", "woven-shirt", [])).toBe("Untitled trouser");
  });
  it("leaves the name when the garment is unchanged or the new automatic name is already used", () => {
    expect(followGarmentName("Untitled tee", "tee", "tee", [])).toBe("Untitled tee");
    expect(followGarmentName("Untitled tee", "tee", "woven-shirt", ["Untitled woven shirt"])).toBe("Untitled tee");
  });
});
