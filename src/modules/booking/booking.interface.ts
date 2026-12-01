import type { BookingStatus } from "../../types";

export interface ICreateBookingPayload {
  event_id: number;
  tickets_booked: number;
}

export interface IBooking {
  id: number;
  event_id: number;
  attendee_id: number;
  tickets_booked: number;
  total_price: string;
  status: BookingStatus;
  created_at: Date;
  updated_at: Date;
}