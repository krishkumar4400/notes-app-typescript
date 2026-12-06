import type { Request, RequestHandler } from "express";
import { jwtVerify } from "jose";
import { and, eq, gt } from "drizzle-orm";
import db from "../config/database.js";
import {
  getJwtSecret,
  JWT_AUDIENCE,
  JWT_ISSUER,
} from "../config/auth.js";
import { authSessionsTable } from "../db/schema.js";

export type AuthContext = {
  userId: number;
  sessionId: string;
};

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

function unauthorized(res: Parameters<RequestHandler>[1]): void {
  res.setHeader("WWW-Authenticate", "Bearer");
  res.status(401).json({ error: "Authentication required" });
}

export const authenticate: RequestHandler = async (req, res, next) => {
  const authorization = req.get("authorization");
  const match = authorization?.match(/^Bearer ([^\s]+)$/i);
  if (!match?.[1]) {
    unauthorized(res);
    return;
  }

  let payload;
  try {
    ({ payload } = await jwtVerify(match[1], getJwtSecret(), {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    }));
  } catch {
    unauthorized(res);
    return;
  }

  const userId = Number(payload.sub);
  const sessionId = payload.sid;
  if (
    !Number.isSafeInteger(userId) ||
    userId < 1 ||
    typeof sessionId !== "string"
  ) {
    unauthorized(res);
    return;
  }

  const [session] = await db
    .select({ id: authSessionsTable.id })
    .from(authSessionsTable)
    .where(
      and(
        eq(authSessionsTable.id, sessionId),
        eq(authSessionsTable.userId, userId),
        gt(authSessionsTable.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!session) {
    unauthorized(res);
    return;
  }

  req.auth = { userId, sessionId };
  next();
};

export function requireAllowedOrigin(
  req: Request,
  res: Parameters<RequestHandler>[1],
  next: Parameters<RequestHandler>[2],
): void {
  const origin = req.get("origin");
  if (origin && origin !== process.env.APP_ORIGIN) {
    res.status(403).json({ error: "Origin is not allowed" });
    return;
  }

  next();
}
