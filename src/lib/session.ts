import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

// Login state is kept in a single cookie holding a signed token ("who you are",
// stamped with a signature only this server can produce). The browser can read
// it but cannot forge or edit it, because it doesn't have SESSION_SECRET.
//
// Only the user id goes in the token — never a password, name or email.

const COOKIE_NAME = "session";
const SESSION_DAYS = 7;

function secretKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    // Failing loudly here beats a confusing "login does nothing" later.
    throw new Error(
      "SESSION_SECRET is missing from .env — copy .env.example to .env and set it.",
    );
  }
  return new TextEncoder().encode(secret);
}

async function sign(userId: string, expiresAt: Date): Promise<string> {
  return new SignJWT({ userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(secretKey());
}

/** Returns the user id from the cookie, or null if absent/expired/tampered. */
export async function readSession(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, secretKey(), {
      algorithms: ["HS256"],
    });
    return typeof payload.userId === "string" ? payload.userId : null;
  } catch {
    // Expired or tampered-with: treat exactly like being logged out.
    return null;
  }
}

export async function createSession(userId: string): Promise<void> {
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const token = await sign(userId, expiresAt);

  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true, // JavaScript in the page can't read it, blunting XSS
    // `secure` requires HTTPS. Localhost is plain HTTP, so this must stay off
    // in development or the cookie is silently dropped and login appears broken.
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax", // blunts cross-site request forgery
    expires: expiresAt,
    path: "/",
  });
}

export async function destroySession(): Promise<void> {
  (await cookies()).delete(COOKIE_NAME);
}
