import { Router } from "express";
import { bookingController } from "./booking.controller";
import authMiddleware from "../../middlewares/auth.middleware";
import { USER_ROLE } from "../../types";

const router = Router();

router.post(
  "/",
  authMiddleware(USER_ROLE.attendee, USER_ROLE.organizer),
  bookingController.addBooking,
);

router.get(
  "/",
  authMiddleware(USER_ROLE.attendee, USER_ROLE.organizer),
  bookingController.getBookings,
);

router.patch(
  "/:id/cancel",
  authMiddleware(USER_ROLE.attendee, USER_ROLE.organizer),
  bookingController.cancelBooking,
);

export const bookingRoute = router;