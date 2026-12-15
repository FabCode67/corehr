import { EmailService } from "./email.service"

type Mock = ReturnType<typeof jest.fn>

function setup(opts: { template?: Record<string, unknown> | null; admins?: { employeeNumber: string; email: string }[]; prefs?: Record<string, unknown>[] } = {}) {
  const template =
    opts.template === undefined
      ? { key: "k", category: "leave", isActive: true, isMandatory: false, subject: "Hi {{name}}", bodyHtml: "<p>{{name}} {{hr_contact_phone}}</p>" }
      : opts.template
  const prisma = {
    emailTemplate: { findUnique: jest.fn().mockResolvedValue(template) },
    employee: { findMany: jest.fn().mockResolvedValue(opts.admins ?? []) },
    notificationPreference: { findMany: jest.fn().mockResolvedValue(opts.prefs ?? []) },
    emailLog: { createMany: jest.fn().mockResolvedValue({ count: 0 }) },
  }
  return { prisma, service: new EmailService(prisma as never) }
}

const params = { templateKey: "k", recipientEmail: "a@x.com", recipientEmployeeId: "E1", variables: { name: "Ann" } }
const rows = (m: Mock) => (m.mock.calls[0][0] as { data: { recipientEmail: string; subject: string; bodyHtml: string; status: string }[] }).data

describe("EmailService.enqueue (with a transaction)", () => {
  it("renders the template and queues one PENDING row per recipient in a single insert", async () => {
    const { prisma, service } = setup({ admins: [{ employeeNumber: "H1", email: "h1@x.com" }, { employeeNumber: "H2", email: "h2@x.com" }] })
    await service.enqueue(params, prisma as never)

    expect(prisma.emailLog.createMany).toHaveBeenCalledTimes(1)
    const data = rows(prisma.emailLog.createMany)
    expect(data.map((r) => r.recipientEmail)).toEqual(["a@x.com", "h1@x.com", "h2@x.com"])
    expect(data[0].subject).toBe("Hi Ann")
    expect(data[0].bodyHtml).toContain("Ann")
    expect(data[0].bodyHtml).not.toContain("{{")
    expect(data.every((r) => r.status === "PENDING")).toBe(true)
  })

  it("does not copy the primary recipient twice when they are an admin", async () => {
    const { prisma, service } = setup({ admins: [{ employeeNumber: "E1", email: "a@x.com" }, { employeeNumber: "H1", email: "h1@x.com" }] })
    await service.enqueue(params, prisma as never)
    expect(rows(prisma.emailLog.createMany).map((r) => r.recipientEmail)).toEqual(["a@x.com", "h1@x.com"])
  })

  it("skips recipients who turned that email category off", async () => {
    const { prisma, service } = setup({
      admins: [{ employeeNumber: "H1", email: "h1@x.com" }],
      prefs: [{ employeeId: "H1", emailEnabled: true, leaveEmails: false }],
    })
    await service.enqueue(params, prisma as never)
    expect(rows(prisma.emailLog.createMany).map((r) => r.recipientEmail)).toEqual(["a@x.com"])
  })

  it("ignores preferences for mandatory templates", async () => {
    const { prisma, service } = setup({
      template: { key: "k", category: "leave", isActive: true, isMandatory: true, subject: "S", bodyHtml: "B" },
      prefs: [{ employeeId: "E1", emailEnabled: false }],
    })
    await service.enqueue(params, prisma as never)
    expect(prisma.notificationPreference.findMany).not.toHaveBeenCalled()
    expect(rows(prisma.emailLog.createMany)).toHaveLength(1)
  })

  it("does nothing for a missing or inactive template", async () => {
    const missing = setup({ template: null })
    await missing.service.enqueue(params, missing.prisma as never)
    expect(missing.prisma.emailLog.createMany).not.toHaveBeenCalled()

    const inactive = setup({ template: { key: "k", category: "leave", isActive: false, isMandatory: false, subject: "S", bodyHtml: "B" } })
    await inactive.service.enqueue(params, inactive.prisma as never)
    expect(inactive.prisma.emailLog.createMany).not.toHaveBeenCalled()
  })

  it("caches the template and the admin list between calls", async () => {
    const { prisma, service } = setup()
    await service.enqueue(params, prisma as never)
    await service.enqueue(params, prisma as never)
    expect(prisma.emailTemplate.findUnique).toHaveBeenCalledTimes(1)
    expect(prisma.employee.findMany).toHaveBeenCalledTimes(1)
  })
})

describe("EmailService.enqueue (without a transaction)", () => {
  it("returns immediately and does the work in the background", async () => {
    const { prisma, service } = setup()
    const result = await service.enqueue(params)
    expect(result).toBeNull()
    await new Promise((r) => setTimeout(r, 20))
    expect(prisma.emailLog.createMany).toHaveBeenCalledTimes(1)
  })

  it("never throws into the caller when the database fails", async () => {
    const { prisma, service } = setup()
    prisma.emailLog.createMany.mockRejectedValue(new Error("db down"))
    await expect(service.enqueue(params)).resolves.toBeNull()
    await new Promise((r) => setTimeout(r, 20))
  })
})
