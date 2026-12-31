import { describe, expect, it } from "vitest";
import { formatMeasurementValue } from "./measurement-display";

describe("formatMeasurementValue", () => {
  it("reads centimetres to 0.1 cm, as the readable Tech Pack prints them", () => {
    expect(formatMeasurementValue(96, "cm")).toBe("96.0");
    expect(formatMeasurementValue(16.00781059358212, "cm")).toBe("16.0");
    expect(formatMeasurementValue(52.46, "cm")).toBe("52.5");
  });

  it("shows any other unit exactly as stored, without conversion or rounding", () => {
    expect(formatMeasurementValue(55.25, "%")).toBe("55.25");
    expect(formatMeasurementValue(3.14159, "mm")).toBe("3.14159");
    expect(formatMeasurementValue(16.00781059358212, "in")).toBe("16.00781059358212");
  });
});
