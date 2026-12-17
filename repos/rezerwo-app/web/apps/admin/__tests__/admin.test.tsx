import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as apiClient from "@rezerwo/api-client";
import type { Booking } from "@rezerwo/api-client";
import AdminPage from "../components/AdminPage";

const roomNames: Record<string, [string, string]> = { wisla: ["Wisła", "Warszawa"], odra: ["Odra", "Warszawa"], pilica: ["Pilica", "Warszawa"], tejo: ["Tejo", "Lizbona"] };
const booking = (id: string, roomId: string, startsAt: string, endsAt: string, status: Booking["status"] = "confirmed", title = "Spotkanie"): Booking =>
  ({ id, roomId, roomName: roomNames[roomId][0], office: roomNames[roomId][1], startsAt, endsAt, title, attendees: 2, status });

// Seed for "today" = 2026-12-17: Wisła and Odra tomorrow, Pilica and Wisła the day after (UTC instants, as the API returns them).
const seedBookings = [
  booking("1", "wisla", "2026-12-18T09:00:00+00:00", "2026-12-18T10:00:00+00:00"),
  booking("2", "odra", "2026-12-18T11:00:00+00:00", "2026-12-18T12:00:00+00:00"),
  booking("5", "pilica", "2026-12-19T09:00:00+00:00", "2026-12-19T10:00:00+00:00"),
  booking("6", "wisla", "2026-12-19T11:00:00+00:00", "2026-12-19T12:00:00+00:00"),
];

function roomsTable() {
  const card = screen.getByRole("heading", { name: "Sale biura" }).closest("section");
  return within(card as HTMLElement).getByRole("table");
}
function bookingsTable() {
  const card = screen.getByRole("heading", { name: "Rezerwacje biura" }).closest("section");
  return within(card as HTMLElement).getByRole("table");
}
function nextBookingOf(room: string) {
  const row = within(roomsTable()).getByRole("row", { name: new RegExp(room) });
  return within(row).getAllByRole("cell")[4].textContent;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-17T07:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("admin page", () => {
  it("shows the two manager screens", () => {
    render(<AdminPage />);
    expect(screen.getByRole("heading", { name: "Sale biura" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Rezerwacje biura" })).toBeInTheDocument();
  });

  it("adds the next booking as the last rooms column and keeps the other tables", async () => {
    vi.spyOn(apiClient, "getBookings").mockResolvedValue(seedBookings);
    render(<AdminPage />);

    expect(within(roomsTable()).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Sala", "Pojemność", "Stawka", "Wyposażenie", "Najbliższa rezerwacja"]);
    expect(within(bookingsTable()).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Spotkanie", "Sala", "Termin", "Status"]);
    await waitFor(() => expect(nextBookingOf("Wisła")).toBe("18 gru, 10:00–11:00"));
    const wisla = within(within(roomsTable()).getByRole("row", { name: /Wisła/ })).getAllByRole("cell").map((cell) => cell.textContent);
    expect(wisla.slice(0, 4)).toEqual(["Wisła", "12 os.", "120 zł/h", "projektorwideokonferencjatablica"]);
    expect(nextBookingOf("Odra")).toBe("18 gru, 12:00–13:00");
    expect(nextBookingOf("Pilica")).toBe("19 gru, 10:00–11:00");
    expect(nextBookingOf("Warta")).toBe("brak");
    expect(within(bookingsTable()).getAllByRole("row")).toHaveLength(5);
  });

  it("skips a cancelled booking and shows the next confirmed one", async () => {
    vi.spyOn(apiClient, "getBookings").mockResolvedValue([{ ...seedBookings[0], status: "cancelled" }, ...seedBookings.slice(1)]);
    render(<AdminPage />);
    await waitFor(() => expect(nextBookingOf("Wisła")).toBe("19 gru, 12:00–13:00"));
  });

  it("uses the moment the panel was opened", async () => {
    vi.spyOn(apiClient, "getBookings").mockResolvedValue(seedBookings);
    vi.setSystemTime(new Date("2026-12-18T09:30:00Z"));
    render(<AdminPage />);
    await waitFor(() => expect(nextBookingOf("Wisła")).toBe("18 gru, 10:00–11:00"));
    vi.setSystemTime(new Date("2026-12-18T10:30:00Z"));
    fireEvent.click(screen.getByRole("button", { name: "Lizbona" }));
    fireEvent.click(screen.getByRole("button", { name: "Warszawa" }));
    expect(nextBookingOf("Wisła")).toBe("18 gru, 10:00–11:00");
  });

  it("shows Lisbon rooms in the Lisbon time zone, including bookings without a title", async () => {
    vi.spyOn(apiClient, "getBookings").mockResolvedValue([...seedBookings, booking("21", "tejo", "2026-12-18T10:00:00+00:00", "2026-12-18T11:00:00+00:00", "confirmed", "")]);
    render(<AdminPage />);
    await waitFor(() => expect(nextBookingOf("Wisła")).toBe("18 gru, 10:00–11:00"));
    fireEvent.click(screen.getByRole("button", { name: "Lizbona" }));
    expect(nextBookingOf("Tejo")).toBe("18 gru, 10:00–11:00");
    expect(nextBookingOf("Douro")).toBe("brak");
    expect(nextBookingOf("Sado")).toBe("brak");
  });

  it("keeps the rooms table when loading data fails", async () => {
    vi.spyOn(apiClient, "getBookings").mockRejectedValue(new Error("offline"));
    render(<AdminPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się pobrać danych biura.");
    expect(within(roomsTable()).getAllByRole("columnheader")).toHaveLength(5);
  });
});
