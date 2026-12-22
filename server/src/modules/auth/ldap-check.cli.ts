/**
 * Active Directory setup check — run on the API server after filling in the
 * LDAP_* settings in .env:
 *
 *   npm run ldap:check              # tests the service-account connection
 *   npm run ldap:check -- jdoe      # ...and looks up a user (no password needed)
 *
 * Reports which domain controller answered, what AD returns for the user,
 * and whether that user matches an active NEXA employee. It never asks for
 * or sends anyone's own password.
 */
import "reflect-metadata"

import { PrismaClient } from "@prisma/client"

import { LdapAuthService } from "./ldap-auth.service"
import { loadLdapConfig } from "./ldap.config"

function loadEnv() {
  const proc = process as NodeJS.Process & { loadEnvFile?: (path?: string) => void }
  try {
    proc.loadEnvFile?.(".env")
  } catch {
    // No .env file — rely on the real environment.
  }
}

async function main() {
  loadEnv()
  const identifier = process.argv[2]
  const config = loadLdapConfig()
  console.log(`Domain controllers: ${config.urls.join(", ")}`)
  console.log(`Base DN:            ${config.baseDn}`)
  console.log(`Match employees by: ${config.matchBy === "employeeID" ? "AD employeeID = employee number" : "AD mail / userPrincipalName = employee email"}`)
  if (config.requiredGroupDn) console.log(`Required group:     ${config.requiredGroupDn}`)

  const { url, found } = await new LdapAuthService().checkConnection(identifier)
  console.log(`\n✓ Connected to ${url} and the service account signed in.`)
  if (!identifier) return

  if (!found) {
    console.log(`✗ No enabled AD user matches "${identifier}"${config.requiredGroupDn ? " in the required group" : ""}.`)
    process.exitCode = 1
    return
  }
  console.log(`✓ Found ${found.dn}`)
  console.log(`  sAMAccountName=${found.sAMAccountName ?? "—"}  mail=${found.mail ?? "—"}  UPN=${found.userPrincipalName ?? "—"}  employeeID=${found.employeeID ?? "—"}`)

  const prisma = new PrismaClient()
  try {
    const email = (found.mail ?? found.userPrincipalName)?.toLowerCase()
    const employee =
      config.matchBy === "employeeID"
        ? found.employeeID
          ? await prisma.employee.findUnique({ where: { employeeNumber: found.employeeID }, select: { employeeNumber: true, firstName: true, lastName: true, isActive: true } })
          : null
        : email
          ? await prisma.employee.findUnique({ where: { email }, select: { employeeNumber: true, firstName: true, lastName: true, isActive: true } })
          : null
    if (!employee) console.log("✗ No NEXA employee matches this AD account — they won't be able to sign in until HR's record matches.")
    else if (!employee.isActive) console.log(`✗ Matches ${employee.firstName} ${employee.lastName} (${employee.employeeNumber}), but that employee is inactive.`)
    else console.log(`✓ Matches active employee ${employee.firstName} ${employee.lastName} (${employee.employeeNumber}). They can sign in.`)
  } catch (error) {
    console.log(`! AD looks good, but the NEXA database couldn't be checked: ${error instanceof Error ? error.message.split("\n").pop() : String(error)}`)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((error: unknown) => {
  console.error(`\n✗ ${error instanceof Error ? error.message : String(error)}`)
  console.error("  The log lines above (from LdapAuthService) give the exact reason — e.g. a wrong service-account password, an untrusted certificate or a firewall.")
  process.exitCode = 1
})
