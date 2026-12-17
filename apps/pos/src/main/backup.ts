import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"
import { copyFile, open, readdir, rename, rm, stat, unlink } from "node:fs/promises"
import { isAbsolute, join } from "node:path"
import { pipeline } from "node:stream/promises"
import Database from "better-sqlite3"
import { backupName, KEPT_BACKUPS, parseBackupName, type BackupFile, type BackupStatus, type Restored, type RestoreInput } from "../shared/backup"
import { financialYearCode, invoiceNumber } from "../shared/billing"
import { creditNoteSeries } from "../shared/refunds"
import { MIGRATIONS, openDatabase, SqliteError, type Db } from "./db"
import { writeLog } from "./log"
import { getSettings } from "./settings"

export class BackupError extends Error {}

const KEY = "backup"
type Saved = Omit<BackupStatus, "sameDisk">

function readSaved(db: Db): Saved {
  const value = db.prepare("SELECT value FROM settings WHERE key = ?").pluck().get(KEY) as string | undefined
  return value ? (JSON.parse(value) as Saved) : { folder: null, at: null, error: null }
}

function save(db: Db, saved: Saved): void {
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run(KEY, JSON.stringify(saved))
}

const isFsError = (err: unknown): err is NodeJS.ErrnoException => err instanceof Error && "code" in err && "syscall" in err
const FS_PROBLEMS: Record<string, string> = {
  ENOENT: "The backup folder isn't there. Is the USB stick plugged in, or the other computer on?",
  ENOTDIR: "The backup folder isn't a folder",
  ENOSPC: "The backup folder is full",
  EACCES: "This computer isn't allowed to write to the backup folder",
  EPERM: "This computer isn't allowed to write to the backup folder",
  EROFS: "The backup folder can only be read, not written to",
}

/** What went wrong, in words for a manager; anything unexpected is passed on as it is. */
function explain(err: unknown): string {
  if (isFsError(err)) return FS_PROBLEMS[err.code ?? ""] ?? err.message
  if (err instanceof BackupError || err instanceof SqliteError) return err.message
  throw err
}

async function sha256(file: string): Promise<string> {
  const hash = createHash("sha256")
  await pipeline(createReadStream(file), hash)
  return hash.digest("hex")
}

/** Checks a database and leaves it as one plain file, without the side files a counter's own database has. */
function settle(file: string): void {
  const copy = new Database(file)
  try {
    copy.pragma("journal_mode = DELETE")
    if (copy.pragma("quick_check", { simple: true }) !== "ok") throw new BackupError("The copy is damaged")
  } finally {
    copy.close()
  }
}

/** Copies under a temporary name and compares, so a stick pulled out halfway never leaves half a backup. */
async function copyChecked(from: string, to: string): Promise<void> {
  const part = `${to}.part`
  await copyFile(from, part)
  const handle = await open(part, "r+")
  await handle.sync().finally(() => handle.close())
  if ((await sha256(part)) !== (await sha256(from))) throw new BackupError("The copy in the backup folder is damaged: try another USB stick or folder")
  await rename(part, to)
}

async function listFiles(folder: string, counterCode: string | null): Promise<BackupFile[]> {
  const names = (await readdir(folder)).flatMap((name) => {
    const parsed = parseBackupName(name)
    return parsed && (counterCode === null || parsed.counterCode === counterCode) ? [{ name, ...parsed }] : []
  })
  const files = await Promise.all(names.map(async (f) => {
    const { mtime, size } = await stat(join(folder, f.name))
    return { ...f, savedAt: mtime.toISOString(), bytes: size }
  }))
  return files.sort((a, b) => b.day.localeCompare(a.day) || a.counterCode.localeCompare(b.counterCode))
}

/** One at a time: backups and restores share the temporary files. */
function oneAtATime() {
  let running: Promise<unknown> | null = null
  const alone = async <T>(work: () => Promise<T>): Promise<T> => {
    // whoever started the one before deals with its failure
    while (running) await running.catch(() => undefined)
    const mine = work().finally(() => (running = null))
    running = mine
    return mine
  }
  return { alone, idle: () => running?.catch(() => undefined) }
}

/** Keeps a second copy of this counter's data in a folder a manager chose, and brings one back. dataDir: where its own database is. */
export function counterBackups(db: Db, dataDir: string) {
  const { alone, idle } = oneAtATime()
  const codeOf = (from: Db) => getSettings(from).store.counterCode
  const folderOrThrow = (): string => {
    const { folder } = readSaved(db)
    if (!folder) throw new BackupError("Choose a backup folder first")
    return folder
  }

  const write = async (folder: string, now: Date) => {
    await stat(folder) // says so when the stick is out, before any work
    const temp = join(dataDir, "backup.tmp.db")
    await rm(temp, { force: true })
    await db.backup(temp)
    settle(temp)
    const code = codeOf(db) || "new"
    await copyChecked(temp, join(folder, backupName(code, now)))
    await unlink(temp)
    // only this counter's own, beyond the newest ones
    const old = (await listFiles(folder, code)).slice(KEPT_BACKUPS)
    await Promise.all(old.map((f) => unlink(join(folder, f.name))))
  }

  /** Never rejects for a missing or full folder: the reason is kept, for managers to see. */
  const run = (now = new Date()): Promise<void> => alone(async () => {
    const { folder } = readSaved(db)
    if (!folder) return
    const error = await write(folder, now).then(() => null, explain)
    if (error !== null) writeLog("error", "backup", error)
    if (!db.open) return // the POS was closed meanwhile
    const saved = readSaved(db)
    save(db, { ...saved, error, at: error === null ? now.toISOString() : saved.at })
  })

  const status = async (): Promise<BackupStatus> => {
    const saved = readSaved(db)
    if (!saved.folder) return { ...saved, sameDisk: false }
    const [own, other] = await Promise.all([stat(dataDir), stat(saved.folder).catch((err: unknown) => (explain(err), null))])
    return { ...saved, sameDisk: own.dev === other?.dev }
  }

  const setFolder = async (folder: string): Promise<void> => {
    const isFolder = isAbsolute(folder) && (await stat(folder).then((s) => s.isDirectory(), (err: unknown) => (explain(err), false)))
    if (!isFolder) throw new BackupError("Choose a folder that exists")
    save(db, { folder, at: null, error: null })
    await run()
  }

  const list = (): Promise<BackupFile[]> =>
    listFiles(folderOrThrow(), codeOf(db) || null).catch((err: unknown) => { throw new BackupError(explain(err)) })

  /** The data from before is kept beside the database, so a wrong choice can be put right. */
  const restore = (input: RestoreInput, now = new Date()): Promise<Restored> => alone(async () => {
    const parsed = parseBackupName(input.name)
    const own = codeOf(db)
    if (!parsed || (own && parsed.counterCode !== own)) throw new BackupError("That isn't a backup of this counter")
    const temp = join(dataDir, "restore.tmp.db")
    await rm(temp, { force: true })
    await copyFile(join(folderOrThrow(), input.name), temp)
    const nextInvoiceNo = prepare(db, temp, input, now)
    const savedAs = join(dataDir, `pos-before-restore-${now.toISOString().replace(/[:.]/g, "-")}.db`)
    await db.backup(savedAs)
    await replaceContents(db, temp)
    await unlink(temp)
    return { nextInvoiceNo, savedAs }
  }).catch((err: unknown) => { throw new BackupError(explain(err)) })

  return { status, run, setFolder, list, restore, idle }
}

export type CounterBackups = ReturnType<typeof counterBackups>

/**
 * Makes a copy ready to take over: checked, brought up to this version of the POS, and with its numbers moved on past
 * every bill this counter is known to have made, as two bills must never share a number. Returns the next bill number.
 */
function prepare(current: Db, file: string, { lastBillNo, lastCreditNoteNo }: RestoreInput, now: Date): string | null {
  settle(file)
  const version = new Database(file, { readonly: true })
  const tooNew = (version.pragma("user_version", { simple: true }) as number) > MIGRATIONS.length
  version.close()
  if (tooNew) throw new BackupError("This backup is from a newer version of the POS: update this counter first")
  const copy = openDatabase(file)
  try {
    const moveOn = copy.prepare("INSERT INTO invoice_series (series, last_no) VALUES (?, ?) ON CONFLICT(series) DO UPDATE SET last_no = MAX(last_no, excluded.last_no)")
    for (const { series, last_no } of current.prepare("SELECT series, last_no FROM invoice_series").all() as { series: string; last_no: number }[]) moveOn.run(series, last_no)
    const code = getSettings(copy).store.counterCode
    const series = `${code}/${financialYearCode(now)}`
    if (code && lastBillNo !== null) moveOn.run(series, lastBillNo)
    if (code && lastCreditNoteNo !== null) moveOn.run(creditNoteSeries(code, now), lastCreditNoteNo)
    // the folder that works on this computer, not the one from when the copy was made
    save(copy, readSaved(current))
    copy.pragma("journal_mode = DELETE")
    const last = copy.prepare("SELECT last_no FROM invoice_series WHERE series = ?").pluck().get(series) as number | undefined
    return code ? invoiceNumber(code, now, (last ?? 0) + 1) : null
  } finally {
    copy.close()
  }
}

/** All in one step of SQLite's own, so a power cut leaves either the old data or the new. */
async function replaceContents(db: Db, file: string): Promise<void> {
  const source = new Database(file, { readonly: true })
  try {
    await source.backup(db.name, { progress: () => 0x7fffffff })
  } finally {
    source.close()
  }
}
