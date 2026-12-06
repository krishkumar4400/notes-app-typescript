export const ACCESS_TOKEN_LIFETIME_SECONDS = 15 * 60;
export const REFRESH_TOKEN_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
export const REFRESH_COOKIE_NAME = "refresh_token";
export const JWT_ISSUER = process.env.JWT_ISSUER ?? "notes-api";
export const JWT_AUDIENCE = process.env.JWT_AUDIENCE ?? "notes-app";

export function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw new Error("JWT_SECRET must be configured with at least 32 bytes");
  }

  return new TextEncoder().encode(secret);
}

export function assertAuthConfig(): void {
  getJwtSecret();
  if (!JWT_ISSUER || !JWT_AUDIENCE) {
    throw new Error("JWT_ISSUER and JWT_AUDIENCE must not be empty");
  }

  const appOrigin = process.env.APP_ORIGIN;
  if (process.env.NODE_ENV === "production" && !appOrigin) {
    throw new Error("APP_ORIGIN must be configured in production");
  }

  if (appOrigin) {
    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(appOrigin);
    } catch {
      throw new Error("APP_ORIGIN must be a valid origin");
    }

    if (
      parsedOrigin.origin !== appOrigin ||
      (process.env.NODE_ENV === "production" && parsedOrigin.protocol !== "https:")
    ) {
      throw new Error("APP_ORIGIN must be an origin and use HTTPS in production");
    }
  }
}
