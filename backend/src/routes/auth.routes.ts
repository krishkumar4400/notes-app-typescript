import { Router } from "express";
import {
  getCurrentUser,
  loginUser,
  logoutUser,
  refreshSession,
  registerUser,
} from "../controllers/auth.controller.js";
import { authenticate, requireAllowedOrigin } from "../middlewares/auth.middleware.js";
import { rateLimit } from "express-rate-limit";

const authRouter = Router();
const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many authentication attempts; try again later" },
});

authRouter.use(requireAllowedOrigin, authRateLimit);
authRouter.post("/register", registerUser);
authRouter.post("/login", loginUser);
authRouter.post("/refresh", refreshSession);
authRouter.post("/logout", logoutUser);
authRouter.get("/me", authenticate, getCurrentUser);

export default authRouter;
