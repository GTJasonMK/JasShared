import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { migrateDocumentFormat } from "../packages/site-tools/src/document-migrate";
import { workspaceDocuments } from "../packages/site-tools/src/workspace";

test("document migration adds the envelope and normalizes legacy fields with a backup", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "jas-document-migration-"));
  const backup = path.join(root, "backup");
  try {
    fs.mkdirSync(path.join(root, "content/notes"), { recursive: true });
    const source = path.join(root, "content/notes/legacy.md");
    fs.writeFileSync(source, "---\ntitle: Legacy\nexcerpt: Summary\npublication: published\n---\n\nBody\n");
    const changed = await migrateDocumentFormat(root, backup);
    const migrated = fs.readFileSync(source, "utf8");
    assert.deepEqual(changed, ["content/notes/legacy.md"]);
    assert.match(migrated, /document: jas\.document/);
    assert.match(migrated, /schemaVersion: 2/);
    assert.match(migrated, /kind: note/);
    assert.match(migrated, /summary: Summary/);
    assert.doesNotMatch(migrated, /excerpt:/);
    assert.equal(fs.readFileSync(path.join(backup, "content/notes/legacy.md"), "utf8"), "---\ntitle: Legacy\nexcerpt: Summary\npublication: published\n---\n\nBody\n");
    assert.deepEqual(await migrateDocumentFormat(root, backup), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("迁移旧引用使用目标实际文档 ID，保留 YAML 注释", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "jas-reference-migration-"));
  try {
    fs.mkdirSync(path.join(root, "content/notes"), { recursive: true });
    fs.writeFileSync(path.join(root, "content/notes/target.md"), "---\ndocument: jas.document\nschemaVersion: 2\nkind: note\nid: doc_existing\nslug: target\ntitle: Target\npublication: published\n---\nTarget body\n");
    const raw = "---\ntitle: Source\n# creative summary\nexcerpt: Retained\npublication: published\nrelated:\n  - type: note\n    # reference\n    slug: target\n---\nSource body\n";
    const source = path.join(root, "content/notes/source.md"); fs.writeFileSync(source, raw);
    await migrateDocumentFormat(root, path.join(root, "backup"));
    assert.match(fs.readFileSync(source, "utf8"), /# creative summary/);
    assert.match(fs.readFileSync(source, "utf8"), /# reference/);
    assert.deepEqual(workspaceDocuments(root).find((item) => item.relative.endsWith("source.md"))?.envelope.metadata.related, [{ kind: "note", id: "doc_existing" }]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
