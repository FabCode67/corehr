import { CallHandler, ExecutionContext, Injectable, NestInterceptor, StreamableFile } from "@nestjs/common"
import type { Request } from "express"
import { Observable, of } from "rxjs"
import { tap } from "rxjs/operators"

const TTL_MS = Number(process.env.SHORT_CACHE_TTL_SECONDS ?? 45) * 1000
const MAX_ENTRIES = 400

interface Entry {
  expires: number
  value: unknown
}

/**
 * Tiny in-memory cache for read-only, expensive aggregate endpoints (HR
 * analytics, executive/compliance/risk dashboards). The same dashboard is
 * re-requested by many users, and again on every filter click, and each call
 * runs a lot of queries; serving a result up to ~45 seconds old makes those
 * repeat views instant. The key includes the signed-in employee and the full
 * URL (filters), so nobody ever sees another user's scoped data.
 *
 * Only GET requests that return plain JSON are cached; downloads
 * (StreamableFile) and anything under an excluded path are never cached.
 * Set SHORT_CACHE_TTL_SECONDS=0 to switch it off.
 */
@Injectable()
export class ShortCacheInterceptor implements NestInterceptor {
  private static readonly store = new Map<string, Entry>()

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request & { user?: { employeeId?: string } }>()
    if (TTL_MS <= 0 || req.method !== "GET" || /saved-views|\/export|\/pdf/.test(req.originalUrl)) {
      return next.handle()
    }

    const key = `${req.user?.employeeId ?? "anon"}|${req.originalUrl}`
    const store = ShortCacheInterceptor.store
    const hit = store.get(key)
    if (hit && hit.expires > Date.now()) return of(hit.value)

    return next.handle().pipe(
      tap((value) => {
        if (value === null || typeof value !== "object" || value instanceof StreamableFile) return
        if (store.size >= MAX_ENTRIES) {
          const oldest = store.keys().next().value
          if (oldest !== undefined) store.delete(oldest)
        }
        store.set(key, { expires: Date.now() + TTL_MS, value })
      })
    )
  }
}
