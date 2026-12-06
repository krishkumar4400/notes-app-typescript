import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import bcrypt from "bcryptjs";
import { SignJWT } from "jose";
import { and, eq, gt } from "drizzle-orm";
import db from "../config/database.js";
import {
  ACCESS_TOKEN_LIFETIME_SECONDS,
  getJwtSecret,
  JWT_AUDIENCE,
  JWT_ISSUER,
  REFRESH_COOKIE_NAME,
  REFRESH_TOKEN_LIFETIME_MS,
} from "../config/auth.js";
import { authSessionsTable, usersTable } from "../db/schema.js";

const BCRYPT_ROUNDS = 12;
let dummyPasswordHash: Promise<string> | undefined;

function getDummyPasswordHash(): Promise<string> {
  dummyPasswordHash ??= bcrypt.hash(
    randomBytes(32).toString("hex"),
    BCRYPT_ROUNDS,
  );
  return dummyPasswordHash;
}

type Credentials = {
  name?: string;
  email?: string;
  password?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseCredentials(body: unknown): Credentials | null {
  if (!isRecord(body)) return null;

  const { name, email, password } = body;
  if (
    (name !== undefined && typeof name !== "string") ||
    typeof email !== "string" ||
    typeof password !== "string"
  ) {
    return null;
  }

  return name === undefined ? { email, password } : { name, email, password };
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return (
    email.length <= 255 &&
    Buffer.byteLength(email, "utf8") <= 255 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
}

function isValidPassword(password: string): boolean {
  return (
    password.length >= 12 &&
    Buffer.byteLength(password, "utf8") <= 72
  );
}

function getRefreshToken(req: Parameters<RequestHandler>[0]): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;

  const matchingCookies = cookieHeader
    .split(";")
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie.startsWith(`${REFRESH_COOKIE_NAME}=`));

  if (matchingCookies.length !== 1) return null;
  const token = matchingCookies[0]?.slice(REFRESH_COOKIE_NAME.length + 1);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function setRefreshCookie(
  res: Parameters<RequestHandler>[1],
  token: string,
): void {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/api/auth",
    maxAge: REFRESH_TOKEN_LIFETIME_MS,
  });
}

function clearRefreshCookie(res: Parameters<RequestHandler>[1]): void {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/api/auth",
  });
}

async function createAccessToken(userId: number, sessionId: string): Promise<string> {
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(String(userId))
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_LIFETIME_SECONDS}s`)
    .sign(getJwtSecret());
}

function isUniqueViolation(error: unknown): boolean {
  return (
    isRecord(error) &&
    error.code === "23505"
  );
}

export const registerUser: RequestHandler = async (req, res, next) => {
  const credentials = parseCredentials(req.body);
  const name = credentials?.name?.trim();
  const email = credentials?.email ? normalizeEmail(credentials.email) : "";
  const password = credentials?.password;

  if (
    !credentials ||
    !name ||
    name.length > 50 ||
    !isValidEmail(email) ||
    !password ||
    !isValidPassword(password)
  ) {
    res.status(400).json({
      error:
        "Provide a name (1-50 characters), a valid email, and a password of 12-72 UTF-8 bytes",
    });
    return;
  }

  try {
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const sessionId = randomUUID();
    const refreshToken = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_LIFETIME_MS);

    const user = await db.transaction(async (tx) => {
      const [createdUser] = await tx
        .insert(usersTable)
        .values({ name, email, password: passwordHash })
        .returning({
          id: usersTable.id,
          name: usersTable.name,
          email: usersTable.email,
          createdAt: usersTable.createdAt,
        });

      if (!createdUser) throw new Error("User insert returned no row");

      await tx.insert(authSessionsTable).values({
        id: sessionId,
        userId: createdUser.id,
        refreshTokenHash: hashRefreshToken(refreshToken),
        expiresAt,
      });

      return createdUser;
    });

    const accessToken = await createAccessToken(user.id, sessionId);
    setRefreshCookie(res, refreshToken);
    res.status(201).json({
      user,
      accessToken,
      tokenType: "Bearer",
      expiresIn: ACCESS_TOKEN_LIFETIME_SECONDS,
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      res.status(409).json({ error: "An account with this email already exists" });
      return;
    }
    next(error);
  }
};

export const loginUser: RequestHandler = async (req, res, next) => {
  const credentials = parseCredentials(req.body);
  const email =
    credentials?.email && credentials.email.length <= 255
      ? normalizeEmail(credentials.email)
      : "";
  const password = credentials?.password;

  if (
    !credentials ||
    !isValidEmail(email) ||
    !password ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    res.status(400).json({ error: "Provide a valid email and password" });
    return;
  }

  try {
    const [user] = await db
      .select({
        id: usersTable.id,
        name: usersTable.name,
        email: usersTable.email,
        password: usersTable.password,
        createdAt: usersTable.createdAt,
      })
      .from(usersTable)
      .where(eq(usersTable.email, email))
      .limit(1);

    const passwordHash = user?.password ?? (await getDummyPasswordHash());
    const passwordMatches = await bcrypt.compare(password, passwordHash);
    if (!user || !passwordMatches) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }

    const sessionId = randomUUID();
    const refreshToken = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_LIFETIME_MS);

    await db.insert(authSessionsTable).values({
      id: sessionId,
      userId: user.id,
      refreshTokenHash: hashRefreshToken(refreshToken),
      expiresAt,
    });

    const accessToken = await createAccessToken(user.id, sessionId);
    setRefreshCookie(res, refreshToken);
    res.status(200).json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        createdAt: user.createdAt,
      },
      accessToken,
      tokenType: "Bearer",
      expiresIn: ACCESS_TOKEN_LIFETIME_SECONDS,
    });
  } catch (error) {
    next(error);
  }
};

export const refreshSession: RequestHandler = async (req, res, next) => {
  const refreshToken = getRefreshToken(req);
  if (!refreshToken) {
    clearRefreshCookie(res);
    res.status(401).json({ error: "Refresh session is invalid or expired" });
    return;
  }

  try {
    const now = new Date();
    const nextRefreshToken = randomBytes(32).toString("base64url");
    const [session] = await db
      .update(authSessionsTable)
      .set({
        refreshTokenHash: hashRefreshToken(nextRefreshToken),
        updatedAt: now,
      })
      .where(
        and(
          eq(authSessionsTable.refreshTokenHash, hashRefreshToken(refreshToken)),
          gt(authSessionsTable.expiresAt, now),
        ),
      )
      .returning({
        id: authSessionsTable.id,
        userId: authSessionsTable.userId,
        expiresAt: authSessionsTable.expiresAt,
      });

    if (!session) {
      clearRefreshCookie(res);
      res.status(401).json({ error: "Refresh session is invalid or expired" });
      return;
    }

    const [user] = await db
      .select({
        id: usersTable.id,
        name: usersTable.name,
        email: usersTable.email,
        createdAt: usersTable.createdAt,
      })
      .from(usersTable)
      .where(eq(usersTable.id, session.userId))
      .limit(1);

    if (!user) {
      clearRefreshCookie(res);
      res.status(401).json({ error: "Refresh session is invalid or expired" });
      return;
    }

    const accessToken = await createAccessToken(user.id, session.id);
    res.cookie(REFRESH_COOKIE_NAME, nextRefreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/api/auth",
      maxAge: Math.max(0, session.expiresAt.getTime() - Date.now()),
    });
    res.status(200).json({
      user,
      accessToken,
      tokenType: "Bearer",
      expiresIn: ACCESS_TOKEN_LIFETIME_SECONDS,
    });
  } catch (error) {
    next(error);
  }
};

export const logoutUser: RequestHandler = async (req, res, next) => {
  if (!req.auth) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  try {
    await db
      .delete(authSessionsTable)
      .where(eq(authSessionsTable.id, req.auth.sessionId));

    clearRefreshCookie(res);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
};

export const getCurrentUser: RequestHandler = async (req, res, next) => {
  if (!req.auth) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  try {
    const [user] = await db
      .select({
        id: usersTable.id,
        name: usersTable.name,
        email: usersTable.email,
        createdAt: usersTable.createdAt,
      })
      .from(usersTable)
      .where(eq(usersTable.id, req.auth.userId))
      .limit(1);

    if (!user) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }

    res.status(200).json({ user });
  } catch (error) {
    next(error);
  }
};
