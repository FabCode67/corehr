import * as XLSX from "xlsx"

import type { ImportTemplateColumn } from "./registry/types"

/** Largest import file accepted, in MB. 50 MB by default (roughly
 *  200,000+ CSV rows); set IMPORT_MAX_FILE_MB on the server to change it.
 *  Keep the client's MAX_IMPORT_FILE_MB (import-manager.tsx), Next's body
 *  limits (next.config.ts) and nginx's client_max_body_size above it. */
const configuredImportMb = Number(process.env.IMPORT_MAX_FILE_MB)
export const MAX_IMPORT_FILE_MB = Number.isFinite(configuredImportMb) && configuredImportMb > 0 ? configuredImportMb : 50
export const MAX_IMPORT_FILE_SIZE_BYTES = MAX_IMPORT_FILE_MB * 1024 * 1024

/** Decodes CSV bytes: UTF-8 when valid (with any Excel "CSV UTF-8" byte-order
 *  mark removed — otherwise it sticks to the first header and that column
 *  is reported missing), else Windows-1252, which is what Excel's plain
 *  "CSV (Comma delimited)" saves, so names with accents aren't garbled. */
function decodeCsv(buffer: Buffer): string {
  let text: string
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer)
  } catch {
    text = new TextDecoder("windows-1252").decode(buffer)
  }
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

export const ALLOWED_IMPORT_MIME_TYPES = new Set([
  "text/csv",
  "application/vnd.ms-excel", // some browsers send this for .csv
  "application/csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", // .xlsx
])

export class SpreadsheetParseError extends Error {}

/**
 * Reads a CSV or XLSX buffer into a plain header row + row objects, using
 * the header row's own text as object keys (so column order in the
 * uploaded file doesn't matter, only column names — "maps columns
 * automatically" per the spec). Blank/empty files throw
 * SpreadsheetParseError so the controller can turn that into a clean
 * validation error instead of an empty-but-"successful" import.
 */
export function parseSpreadsheet(buffer: Buffer, fileName: string): { headers: string[]; rows: Record<string, string>[] } {
  const isCsv = fileName.toLowerCase().endsWith(".csv")

  const workbook = isCsv
    ? XLSX.read(decodeCsv(buffer), { type: "string", raw: false, cellDates: true })
    : XLSX.read(buffer, { type: "buffer", raw: false, cellDates: true })

  const sheetName = workbook.SheetNames[0]
  if (!sheetName) {
    throw new SpreadsheetParseError("The file has no sheets/data.")
  }
  const sheet = workbook.Sheets[sheetName]

  // XLSX is ambiently typed as `any` here (see src/types/xlsx.d.ts), so an
  // untyped call can't take an explicit <string[]> type argument — cast the
  // result instead.
  const asArrays = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: false }) as string[][]
  if (asArrays.length === 0) {
    throw new SpreadsheetParseError("The file is empty.")
  }

  // buildTemplateWorkbook() (below) appends " *" to required columns' header
  // text so the downloaded template visually marks them — but that means
  // the header cell in a filled-out template is literally "First Name *",
  // not "First Name". Strip that marker back off here so parsed headers
  // always match ImportTemplateColumn.header exactly, whether the upload is
  // the official template (with markers) or a hand-built file (without) —
  // otherwise every required-column check in ImportsService.previewFromBuffer
  // fails against the very template this function generates.
  const headers = (asArrays[0] ?? [])
    .map((header: unknown) => String(header ?? "").trim().replace(/\s*\*\s*$/, ""))
    .filter((header: string) => header.length > 0)
  if (headers.length === 0) {
    throw new SpreadsheetParseError("The file has no header row.")
  }

  const dataRows = asArrays.slice(1).filter((line: unknown[]) => line.some((cell: unknown) => String(cell ?? "").trim().length > 0))
  if (dataRows.length === 0) {
    throw new SpreadsheetParseError("The file has a header row but no data rows.")
  }

  const rows = dataRows.map((line: unknown[]) => {
    const record: Record<string, string> = {}
    headers.forEach((header: string, index: number) => {
      record[header] = line[index] !== undefined && line[index] !== null ? String(line[index]).trim() : ""
    })
    return record
  })

  return { headers, rows }
}

/**
 * Builds a downloadable .xlsx template for a module: a header row (exactly
 * the ImportTemplateColumn.header values, required columns marked with
 * " *") plus either one generic example row (default), or — when a config
 * supplies `rows` (see ImportModuleConfig.buildTemplateRows) — one real row
 * per entry, each column falling back to its own `example` value for keys
 * the row object doesn't set.
 */
export function buildTemplateWorkbook(columns: ImportTemplateColumn[], rows?: Record<string, string>[]): Buffer {
  const headerRow = columns.map((column) => (column.required ? `${column.header} *` : column.header))
  const dataRows =
    rows && rows.length > 0
      ? rows.map((row) => columns.map((column) => row[column.key] ?? column.example))
      : [columns.map((column) => column.example)]
  const sheet = XLSX.utils.aoa_to_sheet([headerRow, ...dataRows])
  sheet["!cols"] = columns.map((column, index) => {
    const widestCell = dataRows.reduce((max, row) => Math.max(max, row[index]?.length ?? 0), 0)
    return { wch: Math.max(column.header.length + 2, widestCell + 2, 14) }
  })

  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, "Template")
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer
}

/** Builds a downloadable .csv (Row Number, Employee Number, Module, Error
 *  Description) — the Error Report format the spec calls out explicitly. */
export function buildCsv(headers: string[], rows: (string | number)[][]): Buffer {
  const escape = (value: string | number) => {
    const text = String(value ?? "")
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  const lines = [headers.map(escape).join(","), ...rows.map((row) => row.map(escape).join(","))]
  return Buffer.from(lines.join("\n"), "utf-8")
}
