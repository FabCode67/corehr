CREATE TYPE "PortalRole" AS ENUM ('PROFILE_MANAGER', 'COMPLIANCE_MANAGER', 'RISK_MANAGER');
CREATE TYPE "RoleChangeAction" AS ENUM ('GRANTED', 'REVOKED');
CREATE TYPE "RiskCategory" AS ENUM ('ATTRITION', 'VACANCY', 'CONDUCT', 'COMPLIANCE', 'SKILLS', 'SUCCESSION', 'OTHER');
CREATE TYPE "RiskStatus" AS ENUM ('OPEN', 'MITIGATING', 'ACCEPTED', 'CLOSED');

CREATE TABLE "employee_roles" (
    "id" TEXT NOT NULL,
    "employeeNumber" TEXT NOT NULL,
    "role" "PortalRole" NOT NULL,
    "grantedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "employee_roles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "employee_roles_employeeNumber_role_key" ON "employee_roles"("employeeNumber", "role");
CREATE INDEX "employee_roles_role_idx" ON "employee_roles"("role");
ALTER TABLE "employee_roles" ADD CONSTRAINT "employee_roles_employeeNumber_fkey" FOREIGN KEY ("employeeNumber") REFERENCES "employees"("employeeNumber") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "role_change_logs" (
    "id" TEXT NOT NULL,
    "employeeNumber" TEXT NOT NULL,
    "role" "PortalRole" NOT NULL,
    "action" "RoleChangeAction" NOT NULL,
    "performedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "role_change_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "role_change_logs_employeeNumber_idx" ON "role_change_logs"("employeeNumber");
CREATE INDEX "role_change_logs_createdAt_idx" ON "role_change_logs"("createdAt");

CREATE TABLE "risk_register_entries" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category" "RiskCategory" NOT NULL DEFAULT 'OTHER',
    "departmentId" TEXT,
    "likelihood" INTEGER NOT NULL,
    "impact" INTEGER NOT NULL,
    "ownerId" TEXT,
    "mitigation" TEXT,
    "status" "RiskStatus" NOT NULL DEFAULT 'OPEN',
    "dueDate" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "risk_register_entries_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "risk_register_entries_status_idx" ON "risk_register_entries"("status");
CREATE INDEX "risk_register_entries_departmentId_idx" ON "risk_register_entries"("departmentId");
