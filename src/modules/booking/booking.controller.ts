import type { NextFunction, Request, Response } from "express";
import AppError from "../../utils/AppError";
import { bookingService } from "./booking.service";
import responseFormat from "../../utils/responseFormat";

const getBookingId = (req: Request): string => {
  const { id } = req.params;

  if (typeof id !== "string") {
    throw new AppError(400, "Invalid booking id.");
  }

  return id;
};

const addBooking = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user?.id) {
      throw new AppError(401, "Unauthorized");
    }

    const result = await bookingService.addBookingToDB(req.body, req.user.id);

    responseFormat(res, {
      statusCode: 201,
      success: true,
      message: "Tickets booked successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const getBookings = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user?.id) {
      throw new AppError(401, "Unauthorized");
    }

    const result = await bookingService.getBookingsFromDB(req.user.id);

    responseFormat(res, {
      statusCode: 200,
      success: true,
      message: "Bookings retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const cancelBooking = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    if (!req.user?.id) {
      throw new AppError(401, "Unauthorized");
    }

    const result = await bookingService.cancelBookingOnDB(
      req.user.id,
      getBookingId(req),
    );

    responseFormat(res, {
      statusCode: 200,
      success: true,
      message: "Booking cancelled successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const bookingController = {
  addBooking,
  getBookings,
  cancelBooking,
};