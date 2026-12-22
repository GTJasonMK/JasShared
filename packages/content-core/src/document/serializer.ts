import type { ContentMetadata, DocumentKindId, LineEnding } from "../types";
import { parseDocument, stringify } from "yaml";
import { normalizeContentMetadata, parseMarkdownContent } from "./source";
import type { PublishableDocumentKind } from "../types";
import { DOCUMENT_SCHEMA, DOCUMENT_SCHEMA_VERSION, type DocumentEnvelope } from "./types";
import { isValidDocumentId, isValidDocumentSlug } from "./identity";
import { getDocumentKindDefinition } from "./registry";
import { documentEditingMetadata } from "./projection";

export function createContentDraft(raw: string, type: PublishableDocumentKind): string {
  const parsed = parseMarkdownContent(raw, type);
  return serializeContentDocument({ ...parsed, type, metadata: { publication: "draft", publishedAt: undefined }, frontmatterBlock: parsed.frontmatterBlock ?? undefined, metadataDirty: true });
}

export function createDocumentSource(raw: string, kind: DocumentKindId, id: string, slug: string): string {
  const parsed = parseMarkdownContent(raw, kind);
  return serializeContentDocument({ ...parsed, type: kind, identity: { id, slug, kind }, resetAliases: true, metadata: kind === "markdown" ? {} : { publication: "draft", publishedAt: undefined }, frontmatterBlock: parsed.frontmatterBlock ?? undefined, metadataDirty: true });
}

export function serializeDocumentEnvelope(document: DocumentEnvelope, metadataDirty = true): string {
  const source = document.source;
  if (source.frontmatterRaw.document === DOCUMENT_SCHEMA && (source.frontmatterRaw.schemaVersion !== DOCUMENT_SCHEMA_VERSION || source.frontmatterRaw.kind !== document.kind || source.frontmatterRaw.id !== document.id)) throw new Error("原文档身份无效，请先修复或执行迁移。");
  const current = documentEditingMetadata(document) as unknown as Record<string, unknown>;
  const previous = normalizeContentMetadata(source.frontmatterRaw, document.kind).metadata as unknown as Record<string, unknown>;
  const metadata = Object.fromEntries(Object.keys({ ...previous, ...current }).filter((key) => {
    const before = key === "tags" ? previous[key] ?? [] : previous[key];
    const after = current[key];
    return JSON.stringify(before) !== JSON.stringify(after);
  }).map((key) => [key, current[key]]));
  return serializeContentDocument({ ...source, type: document.kind, content: document.body, metadata, metadataDirty, frontmatterBlock: source.frontmatterBlock ?? undefined, ...(source.frontmatterRaw.document === DOCUMENT_SCHEMA || document.kind === "markdown" ? { identity: { id: document.id, kind: document.kind, slug: document.slug, routeAliases: document.routeAliases } } : {}) });
}

export interface ContentDocumentSaveInput {
  type: DocumentKindId;
  metadata: Partial<ContentMetadata>;
  content: string;
  hasFrontmatter: boolean;
  frontmatterBlock?: string;
  frontmatterRaw?: Record<string, unknown>;
  metadataDirty: boolean;
  hasBom: boolean;
  lineEnding: LineEnding;
  identity?: { id: string; slug: string; kind: DocumentKindId; routeAliases?: string[] };
  resetAliases?: boolean;
}

export function serializeContentDocument(file: ContentDocumentSaveInput): string {
  const identity = identityFields(file);
  const identityDirty = Object.entries(identity).some(([key, value]) => JSON.stringify(file.frontmatterRaw?.[key]) !== JSON.stringify(value));
  let output: string;
  if (file.hasFrontmatter && file.frontmatterBlock && !file.metadataDirty && !identityDirty) {
    output = file.frontmatterBlock + file.content;
  } else {
    output = serializeFrontmatter(file) + file.content;
  }
  output = output.replace(/\r\n/g, "\n");
  if (file.lineEnding === "crlf") output = output.replace(/\n/g, "\r\n");
  return file.hasBom ? "\uFEFF" + output.replace(/^\uFEFF/, "") : output;
}

function identityFields(file: ContentDocumentSaveInput): Record<string, unknown> {
  const identity = file.identity;
  if (!identity) return {};
  if (!isValidDocumentId(identity.id)) throw new Error("文档 ID 无效。");
  if (!isValidDocumentSlug(identity.slug, getDocumentKindDefinition(identity.kind).route.slugPolicy)) throw new Error("文档 slug 无效。");
  return { document: DOCUMENT_SCHEMA, schemaVersion: DOCUMENT_SCHEMA_VERSION, kind: identity.kind, id: identity.id, slug: identity.slug, ...(file.resetAliases || identity.routeAliases !== undefined ? { routeAliases: identity.routeAliases?.length ? identity.routeAliases : undefined } : {}) };
}

const yamlOptions = { lineWidth: 0, defaultStringType: "PLAIN", defaultKeyType: "PLAIN" } as const;

function cleanMetadata(metadata: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(metadata).filter(([key, value]) => {
    if (value === undefined || value === null) return false;
    if (Array.isArray(value) && !value.length) return ["tags", "companions", "techStack"].includes(key);
    return value !== "" || !["demo", "icon"].includes(key);
  }).map(([key, value]) => [key, value && typeof value === "object" && !Array.isArray(value) ? cleanMetadata(value as Record<string, unknown>) : value]));
}

function serializeFrontmatter(file: ContentDocumentSaveInput): string {
  const metadata = { ...file.metadata } as Record<string, unknown>;
  const cleaned = cleanMetadata(metadata);
  const identity = identityFields(file);
  if (file.frontmatterBlock) {
    const match = file.frontmatterBlock.match(/^(---\r?\n)([\s\S]*?)(\r?\n---\r?\n?)$/);
    if (!match) throw new Error("frontmatter 边界格式无效，已保留原文。");
    const doc = parseDocument(match[2]);
    if (doc.errors.length) throw new Error(`frontmatter YAML 解析失败，已保留原文：${doc.errors[0].message}`);
    const original = doc.toJS() ?? {};
    const previous = normalizeContentMetadata(original, file.type).metadata as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(metadata)) {
      if (JSON.stringify(value) === JSON.stringify(previous[key])) continue;
      if (key in cleaned) doc.set(key, cleaned[key]); else doc.delete(key);
    }
    for (const [key, value] of Object.entries(identity)) {
      if (value === undefined) doc.delete(key);
      else if (JSON.stringify(original[key]) !== JSON.stringify(value)) doc.set(key, value);
    }
    return match[1] + doc.toString(yamlOptions).replace(/\n$/, "") + match[3];
  }
  const merged = cleanMetadata({ ...file.frontmatterRaw, ...metadata, ...identity });
  if (file.type === "markdown" && !file.hasFrontmatter && !Object.values(merged).some(Boolean)) return "";
  return `---\n${stringify(merged, yamlOptions)}---\n`;
}
