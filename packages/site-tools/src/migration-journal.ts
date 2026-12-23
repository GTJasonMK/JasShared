import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { atomicWrite, fileVersion } from "./files";

export interface MigrationFile { relative: string; destination: string; before: string | null; next: string }
interface Entry { relative: string; destination: string; before: string | null; after: string; complete: boolean }
interface Journal { version: 2; root: string; entries: Entry[]; complete: boolean; changed: string[] }

export const migrationDigest = (value: string) => createHash("sha256").update(value).digest("hex");
const version = (file: string) => fs.existsSync(file) ? fileVersion(file) : null;

export function applyMigrationFiles(root: string, backupDirectory: string, files: readonly MigrationFile[], journalName = "migration.json"): string[] {
  fs.mkdirSync(backupDirectory, { recursive: true, mode: 0o700 });
  const rootPath = fs.realpathSync(root);
  const journalPath = path.join(backupDirectory, journalName);
  const planned = new Map(files.map((file) => [file.relative, file]));
  let journal: Journal;
  if (fs.existsSync(journalPath)) {
    journal = JSON.parse(fs.readFileSync(journalPath, "utf8")) as Journal;
    if (journal.version !== 2 || journal.root !== rootPath || !Array.isArray(journal.entries)) throw new Error("迁移备份不属于当前工作区或版本不受支持，请使用新的备份目录。");
    if (journal.complete) {
      for (const entry of journal.entries) if (version(entry.destination) !== entry.after) throw new Error(`完成迁移后输入已变化，请使用新的迁移批次：${entry.relative}`);
      return [];
    }
    if (planned.size !== journal.entries.length) throw new Error("迁移期间输入文件集合已变化。");
    for (const entry of journal.entries) {
      const file = planned.get(entry.relative);
      if (!file || file.destination !== entry.destination || migrationDigest(file.next) !== entry.after) throw new Error(`迁移期间输入已变化：${entry.relative}`);
      const current = version(entry.destination);
      if (current !== entry.before && current !== entry.after) throw new Error(`迁移期间输入已变化：${entry.relative}`);
    }
  } else {
    if (fs.readdirSync(backupDirectory).some((name) => !["migration-report.json", "migration-batch.json"].includes(name))) throw new Error("备份目录已有文件且缺少本批迁移记录，请使用空目录。");
    for (const file of files) if (version(file.destination) !== file.before) throw new Error(`迁移计划生成期间输入已变化：${file.relative}`);
    journal = { version: 2, root: rootPath, complete: false, changed: [], entries: files.map((file) => ({ relative: file.relative, destination: file.destination, before: file.before, after: migrationDigest(file.next), complete: false })) };
  }
  const checkpoint = () => atomicWrite(journalPath, JSON.stringify(journal, null, 2) + "\n");
  checkpoint();
  const changed: string[] = [];
  for (const entry of journal.entries) {
    if (entry.complete) continue;
    const current = version(entry.destination);
    if (current !== entry.before && current !== entry.after) throw new Error(`迁移写入前输入已变化：${entry.relative}`);
    if (current !== entry.after) {
      const backup = path.join(backupDirectory, entry.relative);
      if (entry.before !== null) {
        fs.mkdirSync(path.dirname(backup), { recursive: true, mode: 0o700 });
        if (!fs.existsSync(backup)) fs.copyFileSync(entry.destination, backup, fs.constants.COPYFILE_EXCL);
        if (fileVersion(backup) !== entry.before) throw new Error(`迁移备份摘要不匹配：${entry.relative}`);
      }
      fs.mkdirSync(path.dirname(entry.destination), { recursive: true });
      atomicWrite(entry.destination, planned.get(entry.relative)!.next);
      changed.push(entry.relative);
    }
    entry.complete = true;
    if (entry.before !== entry.after && !journal.changed.includes(entry.relative)) journal.changed.push(entry.relative);
    checkpoint();
  }
  journal.complete = true;
  checkpoint();
  return changed;
}
