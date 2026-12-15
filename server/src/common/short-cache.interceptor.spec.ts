import { ExecutionContext } from "@nestjs/common"
import { lastValueFrom, of } from "rxjs"

import { ShortCacheInterceptor } from "./short-cache.interceptor"

function ctx(method: string, url: string, employeeId = "E1"): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ method, originalUrl: url, user: { employeeId } }) }),
  } as unknown as ExecutionContext
}

describe("ShortCacheInterceptor", () => {
  const interceptor = new ShortCacheInterceptor()

  it("serves the second identical GET from cache", async () => {
    const handler = jest.fn(() => of({ n: 1 }))
    const url = `/api/x/${Math.random()}`
    await lastValueFrom(interceptor.intercept(ctx("GET", url), { handle: handler }))
    const second = await lastValueFrom(interceptor.intercept(ctx("GET", url), { handle: handler }))
    expect(second).toEqual({ n: 1 })
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it("never shares a cached result between employees", async () => {
    const handler = jest.fn(() => of({ n: 1 }))
    const url = `/api/y/${Math.random()}`
    await lastValueFrom(interceptor.intercept(ctx("GET", url, "A"), { handle: handler }))
    await lastValueFrom(interceptor.intercept(ctx("GET", url, "B"), { handle: handler }))
    expect(handler).toHaveBeenCalledTimes(2)
  })

  it("does not cache non-GET requests", async () => {
    const handler = jest.fn(() => of({ ok: true }))
    const url = `/api/z/${Math.random()}`
    await lastValueFrom(interceptor.intercept(ctx("POST", url), { handle: handler }))
    await lastValueFrom(interceptor.intercept(ctx("POST", url), { handle: handler }))
    expect(handler).toHaveBeenCalledTimes(2)
  })

  it("does not cache exports", async () => {
    const handler = jest.fn(() => of({ file: true }))
    const url = `/api/report/export?x=${Math.random()}`
    await lastValueFrom(interceptor.intercept(ctx("GET", url), { handle: handler }))
    await lastValueFrom(interceptor.intercept(ctx("GET", url), { handle: handler }))
    expect(handler).toHaveBeenCalledTimes(2)
  })
})
