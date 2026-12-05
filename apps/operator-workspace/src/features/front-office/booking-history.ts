import type { BookingHistoryEntry } from "@ranza/reservations";

/**
 * Which record a booking's history entry is, in words the sheet has copy for
 * (AB-DEF-06). A change of a Stay's status is named by what the desk did:
 * checking in and out and taking either back are different acts that share one
 * table, told apart by where the status came from and went to.
 */
export type HistoryKind =
  | "amended"
  | "departure_changed"
  | "moved"
  | "arrival_time_changed"
  | "reinstated"
  | "checked_in"
  | "checked_out"
  | "check_out_undone"
  | "check_in_undone"
  | "stay_cancelled"
  | "status_changed";

export function historyKindOf(entry: BookingHistoryEntry): HistoryKind {
  if (entry.kind !== "stay_status") return entry.kind;
  const route = `${entry.fromStatus}>${entry.toStatus}`;
  switch (route) {
    case "reserved>in_house":
      return "checked_in";
    case "in_house>departed":
      return "checked_out";
    case "departed>in_house":
      return "check_out_undone";
    case "in_house>reserved":
      return "check_in_undone";
    case "reserved>cancelled":
    case "in_house>cancelled":
      return "stay_cancelled";
    default:
      return "status_changed";
  }
}
