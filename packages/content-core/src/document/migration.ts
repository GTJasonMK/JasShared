import { Document, isMap, isScalar, isSeq, parseDocument } from "yaml";
import { readContentDate } from "../content-common";
import { readPublishedAt } from "../publication-time";
import { readPublication } from "./publication";
import { isPublishableDocumentKind, isValidDocumentId, isValidDocumentSlug, stableDocumentId } from "./identity";
import { getDocumentKindDefinition } from "./registry";
import { DOCUMENT_SCHEMA, DOCUMENT_SCHEMA_VERSION, type DocumentKindId, type DocumentRef, type PublishableDocumentKind } from "./types";

export type LegacyDocumentRefResolver = (kind: PublishableDocumentKind, slug: string) => DocumentRef<PublishableDocumentKind>;

export function migrateDocumentSource(input: { raw: string; kind: DocumentKindId; legacySlug: string; resolveRef: LegacyDocumentRefResolver }): string {
  const { raw, kind, legacySlug, resolveRef } = input;
  const bom = raw.startsWith("\uFEFF") ? "\uFEFF" : "";
  const body = raw.slice(bom.length);
  const newline = raw.includes("\r\n") ? "\r\n" : "\n";
  const match = body.match(/^(---\r?\n)([\s\S]*?)(\r?\n---\r?\n?)([\s\S]*)$/);
  const document = match ? parseDocument(match[2]) : new Document({});
  if (document.errors.length || !isMap(document.contents)) throw new Error(`frontmatter YAML 无法迁移：${document.errors[0]?.message ?? "必须为字段对象。"}`);
  const map = document.contents;
  const original = document.toJS() as Record<string, unknown>;
  let changed = !match;
  const set = (key: string, value: unknown) => {
    if (Object.is(original[key], value)) return;
    document.set(key, value); changed = true;
  };
  const rename = (from: string, to: string) => {
    if (!document.has(from)) return;
    if (document.has(to)) {
      if (JSON.stringify(document.get(from)) !== JSON.stringify(document.get(to))) throw new Error(`旧字段 ${from} 与 ${to} 内容冲突。`);
      document.delete(from);
    } else {
      const pair = map.items.find((item) => isScalar(item.key) && item.key.value === from);
      if (!pair || !isScalar(pair.key)) throw new Error(`旧字段 ${from} 无法迁移。`);
      pair.key.value = to;
    }
    changed = true;
  };
  if (original.document !== undefined && original.document !== DOCUMENT_SCHEMA || original.schemaVersion !== undefined && original.schemaVersion !== DOCUMENT_SCHEMA_VERSION || original.kind !== undefined && original.kind !== kind) throw new Error("文档格式、版本或 kind 与当前迁移不一致。");
  const id = original.id ?? stableDocumentId(kind, legacySlug);
  const slug = original.slug ?? legacySlug;
  if (typeof id !== "string" || !isValidDocumentId(id)) throw new Error("文档 ID 无效。");
  if (typeof slug !== "string" || !isValidDocumentSlug(slug, getDocumentKindDefinition(kind).route.slugPolicy)) throw new Error("文档 slug 无效。");
  set("document", DOCUMENT_SCHEMA); set("schemaVersion", DOCUMENT_SCHEMA_VERSION); set("kind", kind); set("id", id); set("slug", slug);
  if (isPublishableDocumentKind(kind)) {
    if (kind === "project" || kind === "graph" || kind === "roadmap") rename("name", "title");
    rename("excerpt", "summary"); rename("description", "summary");
    const publication = original.publication === undefined ? "published" : readPublication(original.publication);
    set("publication", publication);
    if (original.publishedAt !== undefined) readPublishedAt(original.publishedAt);
    else if (publication === "published") {
      const date = readContentDate(original.date);
      if (date) set("publishedAt", date);
    }
  }
  if (original.related !== undefined) {
    const related = document.get("related", true);
    if (!isSeq(related) || !Array.isArray(original.related)) throw new Error("related 格式无效。");
    original.related.forEach((value, index) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("related 条目格式无效。");
      const ref = value as Record<string, unknown>;
      if (typeof ref.id === "string" && isValidDocumentId(ref.id) && isPublishableDocumentKind(ref.kind)) return;
      if (!isPublishableDocumentKind(ref.type) || typeof ref.slug !== "string") throw new Error("旧 related 引用无效。");
      const target = resolveRef(ref.type, ref.slug);
      const node = related.items[index];
      if (!isMap(node)) throw new Error("related 条目无法迁移。");
      for (const pair of node.items) {
        if (!isScalar(pair.key)) continue;
        if (pair.key.value === "type") { pair.key.value = "kind"; if (isScalar(pair.value)) pair.value.value = target.kind; }
        if (pair.key.value === "slug") { pair.key.value = "id"; if (isScalar(pair.value)) pair.value.value = target.id; }
      }
      changed = true;
    });
  }
  if (!changed) return raw;
  const yaml = document.toString({ lineWidth: 0 }).trimEnd().replace(/\r?\n/g, newline);
  return match ? bom + match[1] + yaml + match[3] + match[4] : `${bom}---${newline}${yaml}${newline}---${newline}${body}`;
}
