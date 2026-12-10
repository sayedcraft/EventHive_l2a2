export const USER_ROLE = {
  attendee: "attendee",
  organizer: "organizer",
} as const;

export type Role = (typeof USER_ROLE)[keyof typeof USER_ROLE];

export const BOOKING_STATUS = {
  confirmed: "confirmed",
  cancelled: "cancelled",
} as const;

export type BookingStatus =
  (typeof BOOKING_STATUS)[keyof typeof BOOKING_STATUS];