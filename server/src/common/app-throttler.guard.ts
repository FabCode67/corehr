import { Injectable } from "@nestjs/common"
import { ThrottlerGuard } from "@nestjs/throttler"
import type { Request } from "express"

/**
 * Registered globally as APP_GUARD (see app.module.ts) — a coarse
 * safety net against a single client hammering the API, plus a much
 * tighter limit on POST /auth/login specifically (via @Throttle() there)
 * to blunt credential-stuffing now that login is real, checked auth
 * rather than a mock cookie (see the auth module).
 *
 * IMPORTANT CAVEAT: this app's Next.js server is the only thing that ever
 * calls this API directly (see lib/api/client.ts's doc comment on the
 * client side) — every real end user's request arrives here already
 * proxied through that one server, so the default IP-based tracking below
 * sees one IP for the entire app's traffic, not one per browser. That
 * makes the coarse default limit mostly a blunt "is something looping out
 * of control" guard rather than real per-user throttling. Login is the
 * one route where this matters most for security, so it's tracked by the
 * attempted email instead of IP — that still catches credential stuffing
 * regardless of how many source IPs an attacker spreads across, and
 * doesn't depend on trusting a forwarded-for header. If this API is ever
 * opened to callers other than this app's own Next.js server, revisit the
 * IP-based tracking for the rest of the routes too.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Request): Promise<string> {
    const isLogin = req.method === "POST" && req.url.includes("/auth/login")
    const email = isLogin && req.body && typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : null
    if (email) return `login:${email}`
    // Every user's traffic reaches the API through the one Next.js server, so
    // tracking by IP would make the whole bank share a single bucket. Track by
    // session instead (the token's signature part identifies the session; it
    // is only used as a bucket name here, the real check is JwtAuthGuard).
    // The 2FA endpoints carry a short-lived token in the body; bucket by it so one
    // user's attempts don't count against everyone else behind the same server IP.
    if (req.method === "POST" && req.url.includes("/auth/2fa/") && req.body) {
      const t = req.body.challengeToken ?? req.body.setupToken
      if (typeof t === "string" && t.length > 16) return `2fa:${t.slice(-24)}`
    }
    const bearer = req.headers.authorization
    if (bearer?.startsWith("Bearer ")) return `session:${bearer.slice(-32)}`
    return req.ip ?? "unknown"
  }
}
