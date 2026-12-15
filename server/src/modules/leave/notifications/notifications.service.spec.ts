import { NotificationsService } from "./notifications.service"

function setup(adminIds: string[]) {
  const prisma = {
    employee: { findMany: jest.fn().mockResolvedValue(adminIds.map((employeeNumber) => ({ employeeNumber }))) },
    notification: {
      create: jest.fn().mockResolvedValue({ id: "n1" }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  }
  return { prisma, service: new NotificationsService(prisma as never) }
}

const base = { type: "LEAVE_REQUEST_SUBMITTED" as never, title: "T", message: "M" }
const written = (m: jest.Mock) => (m.mock.calls[0][0] as { data: { recipientEmployeeId: string }[] }).data.map((d) => d.recipientEmployeeId)

describe("NotificationsService", () => {
  it("create() notifies the recipient and copies every other admin", async () => {
    const { prisma, service } = setup(["H1", "H2"])
    const created = await service.create({ ...base, recipientEmployeeId: "E1" })
    expect(created).toEqual({ id: "n1" })
    expect(prisma.notification.create).toHaveBeenCalledTimes(1)
    expect(written(prisma.notification.createMany)).toEqual(["H1", "H2"])
  })

  it("create() does not duplicate when the recipient is an admin", async () => {
    const { prisma, service } = setup(["E1", "H2"])
    await service.create({ ...base, recipientEmployeeId: "E1" })
    expect(written(prisma.notification.createMany)).toEqual(["H2"])
  })

  it("createMany() sends one row per unique recipient plus admins not already included", async () => {
    const { prisma, service } = setup(["H1", "E2"])
    await service.createMany(["E1", "E2", "E1"], base)
    expect(written(prisma.notification.createMany)).toEqual(["E1", "E2", "H1"])
  })

  it("createMany() does nothing for an empty recipient list", async () => {
    const { prisma, service } = setup(["H1"])
    expect(await service.createMany([], base)).toEqual([])
    expect(prisma.notification.createMany).not.toHaveBeenCalled()
  })

  it("createForAllAdmins() writes one row per admin", async () => {
    const { prisma, service } = setup(["H1", "H2"])
    await service.createForAllAdmins(base)
    expect(written(prisma.notification.createMany)).toEqual(["H1", "H2"])
  })

  it("caches the admin list between calls", async () => {
    const { prisma, service } = setup(["H1"])
    await service.createForAllAdmins(base)
    await service.createForAllAdmins(base)
    expect(prisma.employee.findMany).toHaveBeenCalledTimes(1)
  })
})
