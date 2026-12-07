import { Router } from "express";
import { eventController } from "./event.controller";
import authMiddleware from "../../middlewares/auth.middleware";
import { USER_ROLE } from "../../types";

const router = Router();

router.post(
  "/",
  authMiddleware(USER_ROLE.organizer),
  eventController.createEvent,
);
router.get("/", eventController.getAllEvents);
router.get("/:id", eventController.getSingleEvent);
router.patch(
  "/:id",
  authMiddleware(USER_ROLE.organizer),
  eventController.updateEvent,
);
router.delete(
  "/:id",
  authMiddleware(USER_ROLE.organizer),
  eventController.deleteEvent,
);

export const eventRoute = router;
