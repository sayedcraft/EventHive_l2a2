import type { NextFunction, Request, Response } from "express";
import { eventService } from "./event.service";
import responseFormat from "../../utils/responseFormat";
import AppError from "../../utils/AppError";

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

export const eventController = {
  createEvent,
};