import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("API response mapping", () => {
  it("maps rooms and uses the seeded employee as the default user", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_MODE", "api");
    vi.stubEnv("NEXT_PUBLIC_API_URL", "http://localhost:5078");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([
      { id: 5, office_id: 1, name: "Pilica", capacity: 2, hourly_rate_minor: 2000, equipment: null, is_active: true, weekly_booking_count: 7 },
    ]), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const { getRooms } = await import("./index");
    await expect(getRooms()).resolves.toEqual([
      { id: "5", name: "Pilica", office: "Warszawa", capacity: 2, equipment: null, hourlyRateMinor: 2000, weeklyBookingCount: 7 },
    ]);
    expect(fetchMock).toHaveBeenCalledWith("http://localhost:5078/rooms", expect.objectContaining({
      headers: expect.objectContaining({ "X-User-Id": "1" }),
    }));
  });

  it("maps bookings, availability and created booking responses", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_MODE", "api");
    vi.stubEnv("NEXT_PUBLIC_API_URL", "http://localhost:5078");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify([
        { id: 101, room_id: 1, organizer_id: 1, cost_center_id: 1, title: "Planowanie", attendees_count: 3, starts_at_utc: "2026-11-25T09:00:00Z", ends_at_utc: "2026-11-25T10:00:00Z", status: "confirmed" },
      ]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([
        { startsAtUtc: "2026-11-25T09:00:00Z", endsAtUtc: "2026-11-25T10:00:00Z" },
      ]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 102, room_id: 1, organizer_id: 1, title: "Nowe", attendees_count: 2, starts_at_utc: "2026-11-26T09:00:00Z", ends_at_utc: "2026-11-26T10:00:00Z", status: "confirmed" }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    const { createBooking, getAvailability, getBookings } = await import("./index");
    await expect(getBookings(true)).resolves.toEqual([
      { id: "101", roomId: "1", roomName: "Wisła", office: "Warszawa", startsAt: "2026-11-25T09:00:00Z", endsAt: "2026-11-25T10:00:00Z", title: "Planowanie", attendees: 3, status: "confirmed" },
    ]);
    await expect(getAvailability("1", "2026-11-25")).resolves.toEqual([{ startsAt: "2026-11-25T09:00:00Z", endsAt: "2026-11-25T10:00:00Z" }]);
    await expect(createBooking({ roomId: "1", date: "2026-11-26", startsAt: "09:00", endsAt: "10:00", title: "Nowe", attendees: 2 })).resolves.toEqual({ id: "102" });
    expect(fetchMock).toHaveBeenLastCalledWith("http://localhost:5078/bookings", expect.objectContaining({
      body: JSON.stringify({ roomId: 1, title: "Nowe", attendeesCount: 2, startsAtUtc: new Date("2026-11-26T09:00:00").toISOString(), endsAtUtc: new Date("2026-11-26T10:00:00").toISOString() }),
    }));
  });
});

describe("nextBooking", () => {
  const booking = (id: string, roomId: string, startsAt: string, endsAt: string, status: "confirmed" | "cancelled" = "confirmed") =>
    ({ id, roomId, roomName: roomId, office: "Warszawa", startsAt, endsAt, title: "", attendees: 1, status });
  const now = Date.parse("2026-12-17T12:00:00Z");

  it("returns undefined for a room without upcoming bookings", async () => {
    const { nextBooking } = await import("./index");
    expect(nextBooking([], "1", now)).toBeUndefined();
    expect(nextBooking([booking("a", "1", "2026-12-17T09:00:00Z", "2026-12-17T10:00:00Z")], "1", now)).toBeUndefined();
  });

  it("keeps an ongoing meeting as the next booking", async () => {
    const { nextBooking } = await import("./index");
    const ongoing = booking("ongoing", "1", "2026-12-17T11:30:00Z", "2026-12-17T12:30:00Z");
    const later = booking("later", "1", "2026-12-17T13:00:00Z", "2026-12-17T14:00:00Z");
    expect(nextBooking([later, ongoing], "1", now)).toBe(ongoing);
  });

  it("skips a booking that ends exactly now", async () => {
    const { nextBooking } = await import("./index");
    const ended = booking("ended", "1", "2026-12-17T11:00:00Z", "2026-12-17T12:00:00Z");
    const later = booking("later", "1", "2026-12-17T15:00:00Z", "2026-12-17T16:00:00Z");
    expect(nextBooking([ended, later], "1", now)).toBe(later);
    expect(nextBooking([ended, later], "1", now - 1)).toBe(ended);
  });

  it("ignores cancelled bookings and picks the next confirmed one", async () => {
    const { nextBooking } = await import("./index");
    const cancelled = booking("cancelled", "1", "2026-12-18T09:00:00Z", "2026-12-18T10:00:00Z", "cancelled");
    const confirmed = booking("confirmed", "1", "2026-12-19T11:00:00Z", "2026-12-19T12:00:00Z");
    expect(nextBooking([cancelled, confirmed], "1", now)).toBe(confirmed);
  });

  it("picks the earliest start from unsorted bookings, comparing instants and not text", async () => {
    const { nextBooking } = await import("./index");
    const third = booking("third", "1", "2026-12-20T09:00:00Z", "2026-12-20T10:00:00Z");
    const first = booking("first", "1", "2026-12-18T10:00:00+01:00", "2026-12-18T11:00:00+01:00");
    const second = booking("second", "1", "2026-12-18T09:30:00Z", "2026-12-18T10:30:00Z");
    expect(nextBooking([third, second, first], "1", new Date(now))).toBe(first);
  });

  it("does not mix bookings of other rooms", async () => {
    const { nextBooking } = await import("./index");
    const other = booking("other", "2", "2026-12-18T09:00:00Z", "2026-12-18T10:00:00Z");
    const own = booking("own", "1", "2026-12-18T11:00:00Z", "2026-12-18T12:00:00Z");
    expect(nextBooking([other, own], "1", now)).toBe(own);
    expect(nextBooking([other], "3", now)).toBeUndefined();
  });
});

describe("officeTimeZone", () => {
  it("maps frontend office names to their time zones", async () => {
    const { officeTimeZone } = await import("./index");
    expect(officeTimeZone("Warszawa")).toBe("Europe/Warsaw");
    expect(officeTimeZone("Lizbona")).toBe("Europe/Lisbon");
    expect(officeTimeZone("Lisboa")).toBeUndefined();
  });
});
