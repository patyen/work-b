import { afterEach, describe, expect, it } from "vitest";
import { formatOfficeSlot } from "@rezerwo/date-utils";

const originalTz = process.env.TZ;
afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

describe("formatOfficeSlot", () => {
  it("formats day and hours in the Warsaw office time zone in winter", () => {
    expect(formatOfficeSlot("2026-12-18T09:00:00+00:00", "2026-12-18T10:00:00+00:00", "Europe/Warsaw")).toBe("18 gru, 10:00–11:00");
  });

  it("formats day and hours in the Lisbon office time zone in winter", () => {
    expect(formatOfficeSlot("2026-12-18T10:00:00Z", "2026-12-18T11:00:00Z", "Europe/Lisbon")).toBe("18 gru, 10:00–11:00");
  });

  it("uses the summer offsets of each office", () => {
    expect(formatOfficeSlot("2026-07-14T08:00:00Z", "2026-07-14T09:30:00Z", "Europe/Warsaw")).toBe("14 lip, 10:00–11:30");
    expect(formatOfficeSlot("2026-07-14T08:00:00Z", "2026-07-14T09:30:00Z", "Europe/Lisbon")).toBe("14 lip, 09:00–10:30");
  });

  it("takes the day from the office time zone when it differs from UTC", () => {
    expect(formatOfficeSlot("2026-12-18T23:30:00Z", "2026-12-19T00:30:00Z", "Europe/Warsaw")).toBe("19 gru, 00:30–01:30");
  });

  it("does not depend on the time zone of the process", () => {
    process.env.TZ = "America/New_York";
    expect(formatOfficeSlot("2026-12-18T09:00:00Z", "2026-12-18T10:00:00Z", "Europe/Warsaw")).toBe("18 gru, 10:00–11:00");
    process.env.TZ = "Asia/Tokyo";
    expect(formatOfficeSlot("2026-12-18T09:00:00Z", "2026-12-18T10:00:00Z", "Europe/Warsaw")).toBe("18 gru, 10:00–11:00");
  });
});
