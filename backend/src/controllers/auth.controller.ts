import db from "../config/database.js";
import type { Request, Response, NextFunction } from "express";
import { usersTable } from "../db/schema.js";

type RegisterBody = {
  name: string;
  email: string;
  password: string;
};

const registerUser = async(req: Request,res: Response) => {
    try {
        const {name, email, password}: RegisterBody = req.body;
        const existingUser = await db.select().from(usersTable).where(email);

    } catch (error) {
        console.log(error);
    }
}
