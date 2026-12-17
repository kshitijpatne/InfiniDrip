import { describe, expect, it } from "vitest";
import { fieldSlotMessage, topMessage, type SlotMessage } from "./message-slots";

const message = (level: SlotMessage["level"], text: string = level): SlotMessage => ({ level, text });

describe("one message per slot", () => {
  it("lets validation beat a warning, a warning beat a tip and a tip beat selection status", () => {
    const order: SlotMessage["level"][] = ["validation", "warn", "info", "selection"];
    for (let top = 0; top < order.length; top += 1) {
      const present = order.slice(top);
      // Whatever order they arrive in, the highest level is shown.
      expect(topMessage([...present].reverse().map((level) => message(level)))).toEqual(message(order[top]!));
    }
    expect(topMessage([])).toBeNull();
    expect(topMessage([null, undefined, message("warn", "")])).toBeNull();
  });

  it("keeps the first of equal messages, so rule order decides", () => {
    expect(topMessage([message("warn", "first"), message("warn", "second")])!.text).toBe("first");
  });

  it("shows a field's validation before its own notes, and only notes for that field", () => {
    const notes = [
      { level: "info" as const, field: "ease", text: "tip" },
      { level: "warn" as const, field: "ease", text: "warning" },
      { level: "warn" as const, field: "bicep", text: "elsewhere" },
      { level: "ok" as const, field: "ease", text: "fine" },
    ];
    expect(fieldSlotMessage("Ease: enter a number.", notes, "ease")).toEqual(message("validation", "Ease: enter a number."));
    expect(fieldSlotMessage(undefined, notes, "ease")).toEqual(message("warn", "warning"));
    expect(fieldSlotMessage(undefined, notes.filter((note) => note.level !== "warn"), "ease")).toEqual(message("info", "tip"));
    expect(fieldSlotMessage(undefined, notes, "length")).toBeNull();
  });
});
