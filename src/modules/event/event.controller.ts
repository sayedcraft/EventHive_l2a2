import type { NextFunction, Request, Response } from "express";
import { eventService } from "./event.service";
import responseFormat from "../../utils/responseFormat";
import AppError from "../../utils/AppError";

const getEventId = (req: Request): string => {
  const { id } = req.params;

  if (typeof id !== "string") {
    throw new AppError(400, "Invalid event id");
  }

  return id;
};

const createEvent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user?.id) {
      throw new AppError(401, "Unauthorized");
    }

    const result = await eventService.createEventIntoDB(req.body, req.user.id);

    responseFormat(res, {
      statusCode: 201,
      success: true,
      message: "Event created successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const getAllEvents = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const search =
      typeof req.query.search === "string"
        ? req.query.search.trim()
        : undefined;

    const result = await eventService.getAllEventsFromDB(search);

    responseFormat(res, {
      statusCode: 200,
      success: true,
      message: "Events retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const getSingleEvent = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const result = await eventService.getSingleEventsFromDB(getEventId(req));

    responseFormat(res, {
      statusCode: 200,
      success: true,
      message: "Event retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const updateEvent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user?.id) {
      throw new AppError(401, "Unauthorized");
    }

    const result = await eventService.updateEventOnDB(
      req.body,
      getEventId(req),
      req.user.id,
    );

    responseFormat(res, {
      statusCode: 200,
      success: true,
      message: "Event updated successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};
const deleteEvent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user?.id) {
      throw new AppError(401, "Unauthorized");
    }

    const result = await eventService.deleteEventFromDB(
      getEventId(req),
      req.user.id,
    );

    responseFormat(res, {
      statusCode: 200,
      success: true,
      message: "Event deleted successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const eventController = {
  createEvent,
  getAllEvents,
  getSingleEvent,
  updateEvent,
  deleteEvent,
};
