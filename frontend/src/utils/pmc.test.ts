import { describe, expect, it } from "vitest";
import { formatPValue, formatSigned, normalizePmcId } from "./pmc";

describe("pmc helpers", () => {
  it("normalizes numeric and prefixed PMCIDs", () => {
    expect(normalizePmcId("4022420")).toBe("PMC4022420");
    expect(normalizePmcId("pmc4022420")).toBe("PMC4022420");
    expect(normalizePmcId("  PMC12345  ")).toBe("PMC12345");
  });

  it("rejects empty and malformed PMCIDs", () => {
    expect(() => normalizePmcId("")).toThrow();
    expect(() => normalizePmcId("PMC")).toThrow();
    expect(() => normalizePmcId("PMID12345")).toThrow();
    expect(() => normalizePmcId("123-abc")).toThrow();
  });

  it("formats signed breakdown values and p-values", () => {
    expect(formatSigned(4)).toBe("+4");
    expect(formatSigned(0)).toBe("0");
    expect(formatSigned(-1)).toBe("-1");
    expect(formatPValue(0.0002)).toBe("< 0.001");
    expect(formatPValue(0.041)).toBe("0.041");
  });
});
