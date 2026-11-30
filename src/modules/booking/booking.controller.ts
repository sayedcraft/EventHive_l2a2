import type { NextFunction, Request, Response } from "express";
import AppError from "../../utils/AppError";
import { bookingService } from "./booking.service";
import responseFormat from "../../utils/responseFormat";

const addBooking = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user?.id) {
      throw new AppError(401, "Unauthorized user.");
    }

    const { id } = req.params;
    const result = await bookingService.addBookingToDB(req.body, req.user.id);

    responseFormat(res, {
      statusCode: 201,
      success: true,
      message: "Ticket booked successfully.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const getBookings = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user?.id) {
      throw new AppError(401, "Unauthorized user.");
    }

    const result = await bookingService.getBookingsFromDB(req.user.id);

    responseFormat(res, {
      statusCode: 201,
      success: true,
      message: "Bookings retrieved successfully.",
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
      throw new AppError(401, "Unauthorized user.");
    }
    const { id } = req.params;
    const result = await bookingService.cancelBookingOnDB(
      req.user.id,
      id as string,
    );

    responseFormat(res, {
      statusCode: 200,
      success: true,
      message: "Booking cancelled successfully.",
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