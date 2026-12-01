import { describe, expect, it } from "vitest";
import { isKnownAppPath, safeNext } from "./safe-next";

describe("safeNext post-login path allowlist", () => {
  it("keeps valid Cadence routes and query parameters", () => {
    expect(isKnownAppPath("/today")).toBe(true);
    expect(safeNext("/today")).toBe("/today");
    expect(safeNext("/program")).toBe("/program");
    expect(safeNext("/history?month=2026-11")).toBe("/history?month=2026-11");
    expect(safeNext("/privacy")).toBe("/privacy");
    expect(safeNext("/changelog")).toBe("/changelog");
  });

  it("falls back to /today for unknown routes or open-redirect attempts", () => {
    expect(safeNext("/closet")).toBe("/today");
    expect(safeNext("/unknown-route")).toBe("/today");
    expect(safeNext("//evil.example.com")).toBe("/today");
    expect(safeNext("https://evil.example.com")).toBe("/today");
    expect(safeNext("/\\evil")).toBe("/today");
    expect(safeNext(null)).toBe("/today");
  });
});
