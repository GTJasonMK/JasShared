import { assertDocumentIdentities, isPublishableDocumentKind, migrateDocumentSource, parseDocumentEnvelope, documentRefKey, type DocumentEnvelope, type LegacyDocumentRefResolver } from "@jas/content-core";
import { withWorkspaceLock, workspaceFile } from "./files";
import { applyMigrationFiles, migrationDigest, type MigrationFile } from "./migration-journal";
import { workspaceDocuments } from "./workspace";

export function planDocumentMigrations(root: string): { files: MigrationFile[]; documents: DocumentEnvelope[]; resolveRef: LegacyDocumentRefResolver } {
  const source = workspaceDocuments(root);
  const addresses = new Map<string, { kind: Exclude<DocumentEnvelope["kind"], "markdown">; id: string }>();
  for (const document of source) {
    const { envelope } = document;
    if (!isPublishableDocumentKind(envelope.kind)) throw new Error("博客文档 kind 无效。");
    for (const slug of new Set([document.legacySlug, envelope.slug, ...(envelope.routeAliases ?? [])])) {
      const key = `${envelope.kind}:${slug}`;
      const previous = addresses.get(key);
      if (previous && previous.id !== envelope.id) throw new Error(`迁移引用地址冲突：${key}`);
      addresses.set(key, { kind: envelope.kind, id: envelope.id });
    }
  }
  const resolveRef: LegacyDocumentRefResolver = (kind, slug) => {
    const ref = addresses.get(`${kind}:${slug.replace(/\\/g, "/")}`);
    if (!ref) throw new Error(`迁移引用的目标不存在：${kind}:${slug}`);
    return ref;
  };
  const documents: DocumentEnvelope[] = [];
  const files = source.map((item): MigrationFile => {
    const { kind } = item.envelope;
    if (!isPublishableDocumentKind(kind)) throw new Error("博客文档 kind 无效。");
    try {
      const next = migrateDocumentSource({ raw: item.raw, kind, legacySlug: item.legacySlug, resolveRef });
      const envelope = parseDocumentEnvelope({ kind, raw: next, storagePath: item.relative, slug: item.legacySlug });
      const issues = envelope.issues.filter((issue) => issue.level === "blocking" || envelope.metadata.publication === "published" && issue.level === "error" || issue.code.startsWith("document.body."));
      if (issues.length) throw new Error(issues.map((issue) => issue.message).join("；"));
      documents.push(envelope);
      return { relative: item.relative, destination: workspaceFile(root, item.relative), before: migrationDigest(item.raw), next };
    } catch (error) { throw new Error(`${item.relative}：${error instanceof Error ? error.message : String(error)}`); }
  });
  assertDocumentIdentities(documents);
  const refs = new Set(documents.map((document) => documentRefKey(document)));
  for (const document of documents) for (const related of document.metadata.related ?? []) if (!refs.has(documentRefKey(related))) throw new Error(`${document.storagePath}：迁移后的 related 目标不存在 ${documentRefKey(related)}`);
  return { files, documents, resolveRef };
}

export async function migrateDocumentFormat(root: string, backupDirectory: string): Promise<string[]> {
  return withWorkspaceLock(root, () => applyMigrationFiles(root, backupDirectory, planDocumentMigrations(root).files, "document-migration.json"));
}
