import { describe, it, expect } from "vitest";
import { normalizeBdPhone, parseDose, doseInstructionBn, checkAllergies } from "./index";

describe("phone", () => {
  it("normalises common formats", () => {
    expect(normalizeBdPhone("01712345678")).toBe("+8801712345678");
    expect(normalizeBdPhone("+880 1712-345678")).toBe("+8801712345678");
    expect(normalizeBdPhone("০১৭১২৩৪৫৬৭৮")).toBe("+8801712345678");
  });
  it("rejects invalid numbers", () => {
    expect(normalizeBdPhone("01212345678")).toBeNull();
    expect(normalizeBdPhone("12345")).toBeNull();
  });
});

describe("dose", () => {
  it("parses patterns", () => {
    expect(parseDose("1+0+1")).toEqual({ morning: 1, noon: 0, night: 1 });
    expect(parseDose("½+0+½")).toEqual({ morning: 0.5, noon: 0, night: 0.5 });
    expect(parseDose("1+1")).toBeNull();
  });
  it("writes Bangla instructions", () => {
    expect(doseInstructionBn({ morning: 1, noon: 0, night: 1 }, "after_food", 7)).toBe("সকালে ১টা, রাতে ১টা — খাবারের পরে — ৭ দিন");
  });
});

describe("allergy", () => {
  it("flags any brand of an allergic generic", () => {
    const alerts = checkAllergies(
      [{ genericId: "g-amox", genericName: "Amoxicillin", brandName: "Brand B" }, { genericId: "g-para", genericName: "Paracetamol" }],
      [{ genericId: "g-amox", genericName: "Amoxicillin", reaction: "Rash", severity: "severe", recordedAt: "2023-03-01" }],
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.item.brandName).toBe("Brand B");
  });
});
