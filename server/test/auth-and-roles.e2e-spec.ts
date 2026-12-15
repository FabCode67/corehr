import { INestApplication, ValidationPipe } from "@nestjs/common"
import { Test } from "@nestjs/testing"
import request from "supertest"

import { AppModule } from "../src/app.module"

/**
 * Needs a migrated + seeded test database (see .github/workflows/ci.yml).
 * Credentials come from the same SEED_HR_HEAD_* variables the seed uses.
 */
const ADMIN_EMAIL = process.env.SEED_HR_HEAD_EMAIL ?? "mwanafunzifabrice@gmail.com"
const ADMIN_PASSWORD = process.env.SEED_HR_HEAD_PASSWORD ?? "Staff@123"

describe("Auth and portal roles (e2e)", () => {
  let app: INestApplication
  let token: string

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile()
    app = moduleRef.createNestApplication()
    app.setGlobalPrefix("api")
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
    await app.init()
  })

  afterAll(async () => {
    delete process.env.TWO_FACTOR_REQUIRED
    await app.close()
  })

  it("rejects requests without a token", async () => {
    await request(app.getHttpServer()).get("/api/portal-roles/directory").expect(401)
  })

  it("rejects a forged token", async () => {
    await request(app.getHttpServer()).get("/api/portal-roles/mine").set("Authorization", "Bearer not.a.token").expect(401)
  })

  it("rejects a wrong password", async () => {
    await request(app.getHttpServer()).post("/api/auth/login").send({ email: ADMIN_EMAIL, password: "definitely-wrong" }).expect(401)
  })

  it("rejects a malformed login body", async () => {
    await request(app.getHttpServer()).post("/api/auth/login").send({ email: "not-an-email" }).expect(400)
  })

  it("with two-factor on, a correct password does NOT give a session", async () => {
    delete process.env.TWO_FACTOR_REQUIRED
    const res = await request(app.getHttpServer()).post("/api/auth/login").send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }).expect(201)
    expect(res.body.accessToken).toBeUndefined()
    // Either the account still has to set 2FA up, or it must enter a code.
    expect(res.body.twoFactorSetupRequired === true || res.body.twoFactorRequired === true).toBe(true)
  })

  it("rejects forged two-factor tokens", async () => {
    await request(app.getHttpServer()).post("/api/auth/2fa/verify").send({ challengeToken: "forged", code: "123456" }).expect(401)
    await request(app.getHttpServer()).post("/api/auth/2fa/setup/start").send({ setupToken: "forged", method: "EMAIL" }).expect(401)
    await request(app.getHttpServer()).post("/api/auth/2fa/verify").send({ challengeToken: "forged", code: "abc" }).expect(400)
  })

  it("logs the seeded HR admin in and returns an access token (two-factor switched off for this test)", async () => {
    process.env.TWO_FACTOR_REQUIRED = "false"
    const res = await request(app.getHttpServer()).post("/api/auth/login").send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }).expect(201)
    expect(typeof res.body.accessToken).toBe("string")
    token = res.body.accessToken
  })

  it("lets the HR admin read the role directory and audit log", async () => {
    await request(app.getHttpServer()).get("/api/portal-roles/directory").set("Authorization", `Bearer ${token}`).expect(200)
    await request(app.getHttpServer()).get("/api/portal-roles/audit").set("Authorization", `Bearer ${token}`).expect(200)
  })

  it("rejects assigning an unknown role", async () => {
    await request(app.getHttpServer())
      .post("/api/portal-roles/assign")
      .set("Authorization", `Bearer ${token}`)
      .send({ employeeId: "X", role: "SUPER_ADMIN" })
      .expect(400)
  })

  it("keeps public password-reset endpoints open without a token", async () => {
    const res = await request(app.getHttpServer()).post("/api/auth/forgot-password").send({ email: "nobody@example.com" })
    expect(res.status).not.toBe(401)
  })
})
