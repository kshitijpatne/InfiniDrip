/**
 * Human-readable text for a measurement value. Centimetres read to 0.1 cm,
 * the readable Tech Pack's reading precision; any other unit is shown exactly
 * as stored because its sensible precision is not known here, and nothing is
 * converted. Display only: inputs, records, calculations and machine exchange
 * keep the exact number.
 */
export function formatMeasurementValue(value: number, unit: string): string {
  return unit === "cm" ? value.toFixed(1) : String(value);
}
