import express from "express";
import authRouter from "./routes/auth.routes.js";

const app = express();

// middlewares
app.use(express.json());

// routes
app.use("/api/auth", authRouter);

export default app;
