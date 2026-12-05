import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";

export type Actor = { id: string; role: "traveler" | "property_manager" | "booking_support" | "admin" };
declare global {
  namespace Express { interface Request { actor?: Actor } }
}

function secret() {
  const value = process.env.JWT_SECRET;
  return value && value.length >= 32 ? value : null;
}
export function authIsConfigured() { return secret() !== null; }

export function issueAccessToken(actor: Actor) {
  const key = secret();
  if (!key) throw new Error("JWT_SECRET must contain at least 32 characters.");
  return jwt.sign({ role: actor.role }, key, { subject: actor.id, issuer: "tripsphere", audience: "tripsphere-web", algorithm: "HS256", expiresIn: "15m" });
}

export function authenticate(req: Request, res: Response, next: NextFunction) {
  const key = secret();
  if (!key) return res.status(503).json({ error: { code: "AUTH_UNAVAILABLE", message: "Authentication is not configured." } });
  const match = /^Bearer (.+)$/i.exec(req.header("authorization") ?? "");
  if (!match) return res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Sign in to continue." } });
  try {
    const claims = jwt.verify(match[1], key, { algorithms: ["HS256"], issuer: "tripsphere", audience: "tripsphere-web" });
    if (typeof claims === "string" || !claims.sub || !["traveler", "property_manager", "booking_support", "admin"].includes(String(claims.role))) {
      return res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "The access token is invalid." } });
    }
    req.actor = { id: claims.sub, role: claims.role as Actor["role"] };
    return next();
  } catch {
    return res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "The access token is invalid or expired." } });
  }
}

export function requireRole(...roles: Actor["role"][]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.actor) return res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Sign in to continue." } });
    if (!roles.includes(req.actor.role)) return res.status(403).json({ error: { code: "FORBIDDEN", message: "You do not have permission to perform this action." } });
    return next();
  };
}
