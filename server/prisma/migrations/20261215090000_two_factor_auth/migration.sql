CREATE TYPE "TwoFactorMethod" AS ENUM ('EMAIL', 'TOTP');
CREATE TYPE "TwoFactorPurpose" AS ENUM ('EMAIL_LOGIN', 'EMAIL_SETUP', 'TOTP_SETUP');

ALTER TABLE "employees"
  ADD COLUMN "twoFactorMethod" "TwoFactorMethod",
  ADD COLUMN "twoFactorSecret" TEXT,
  ADD COLUMN "twoFactorLastStep" INTEGER,
  ADD COLUMN "twoFactorFailedAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "twoFactorLockedUntil" TIMESTAMP(3),
  ADD COLUMN "twoFactorEnabledAt" TIMESTAMP(3);

CREATE TABLE "two_factor_challenges" (
    "id" TEXT NOT NULL,
    "employeeNumber" TEXT NOT NULL,
    "purpose" "TwoFactorPurpose" NOT NULL,
    "codeHash" TEXT,
    "secretEnc" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "two_factor_challenges_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "two_factor_challenges_employeeNumber_purpose_key" ON "two_factor_challenges"("employeeNumber", "purpose");

CREATE TABLE "security_audit_logs" (
    "id" TEXT NOT NULL,
    "employeeNumber" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "performedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "security_audit_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "security_audit_logs_employeeNumber_idx" ON "security_audit_logs"("employeeNumber");
CREATE INDEX "security_audit_logs_createdAt_idx" ON "security_audit_logs"("createdAt");
