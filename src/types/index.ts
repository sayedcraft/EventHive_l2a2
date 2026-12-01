export type Role = "attendee" | "organizer";

export const USER_ROLE = {
  attendee: "attendee",
  organizer: "organizer",
} as const;

export type BookingStatus = "confirmed" | "cancelled";

export const BOOKING_STATUS = {
  confirmed: "confirmed",
  cancelled: "cancelled",
};