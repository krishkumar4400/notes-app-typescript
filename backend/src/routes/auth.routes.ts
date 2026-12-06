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
const credentialRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many authentication attempts; try again later" },
});
const refreshRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many refresh attempts; try again later" },
});

authRouter.use(requireAllowedOrigin);
authRouter.post("/register", credentialRateLimit, registerUser);
authRouter.post("/login", credentialRateLimit, loginUser);
authRouter.post("/refresh", refreshRateLimit, refreshSession);
authRouter.post("/logout", authenticate, logoutUser);
authRouter.get("/me", authenticate, getCurrentUser);

export default authRouter;
