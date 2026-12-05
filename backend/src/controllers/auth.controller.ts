import db from "../config/database.js";
import type { Request, Response, NextFunction } from "express";
import { usersTable } from "../db/schema.js";
import { eq } from "drizzle-orm";

type RegisterBody = {
  name: string;
  email: string;
  password: string;
};

const registerUser = async (req: Request, res: Response) => {
  try {
    const { name, email, password }: RegisterBody = req.body;
    const existingUser = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.email, email))
      .limit(1);

    console.log(existingUser);
    return res.status(200).json({
      message: "request accepted",
      success: true,
    });
  } catch (error) {
    console.log(error);
  }
};

export { registerUser };
