import type { Request, Response } from "express";
import responseFormat from "../../utils/responseFormat";
import { authService } from "./auth.service";

const createUser = async (req: Request, res: Response) => {
  try {
    const result = await authService.createUserIntoDB(req.body);

    responseFormat(res, {
      statusCode: 201,
      success: true,
      message: "User registered successfully",
      data: result,
    });
  } catch (error: any) {
    responseFormat(res, {
      statusCode: 500,
      success: false,
      message: error?.message,
      data: error,
    });
  }
};

const loginUser = async (req: Request, res: Response) => {
  try {
    const result = await authService.loginUserIntoApp(req.body);

    responseFormat(res, {
      statusCode: 200,
      success: true,
      message: "Login successful",
      data: result,
    });
  } catch (error: any) {
    responseFormat(res, {
      statusCode: 500,
      success: false,
      message: error?.message,
      data: error,
    });
  }
};

export const userController = {
  createUser,
  loginUser,
};