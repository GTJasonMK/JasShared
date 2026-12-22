import { parse as parseYAML } from "yaml";
import { ZodError } from "zod";
import { getDocumentKindDefinition } from "./registry";
import type { ContentMetadata, DocumentKindId, LineEnding } from "../types";

export { parseRoadmapItemsFromContent } from "../roadmap-content";

export interface ParsedDocumentSource {
  metadata: ContentMetadata;
  issues: string[];
  frontmatterRaw: Record<string, unknown>;
  frontmatterBlock: string | null;
  content: string;
  hasFrontmatter: boolean;
  hasBom: boolean;
  lineEnding: LineEnding;
}

export function parseDocumentSource(raw: string, type: DocumentKindId): ParsedDocumentSource {
  const hasBom = raw.startsWith("\uFEFF");
  const text = hasBom ? raw.slice(1) : raw;
  const lineEnding: LineEnding = text.includes("\r\n") ? "crlf" : "lf";
  const match = text.match(/^(---\r?\n)([\s\S]*?)(\r?\n---\r?\n?)([\s\S]*)$/);
  const base = { content: (match ? match[4] : text).replace(/\r\n/g, "\n"), frontmatterBlock: match ? match[1] + match[2] + match[3] : null, hasFrontmatter: !!match, hasBom, lineEnding };
  if (!match) return { ...base, ...normalizeDocumentMetadata(type === "markdown" ? {} : { publication: "draft" }, type), frontmatterRaw: {} };
  let fields: Record<string, unknown>;
  try {
    const parsed: unknown = parseYAML(match[2]);
    if (parsed !== undefined && parsed !== null && (typeof parsed !== "object" || Array.isArray(parsed))) throw new Error("frontmatter 必须为字段对象。");
    fields = (parsed ?? {}) as Record<string, unknown>;
  } catch (error) {
    return { ...base, metadata: normalizeDocumentMetadata(type === "markdown" ? {} : { publication: "draft" }, type).metadata, issues: [`${type} frontmatter YAML 解析失败：${errorMessage(error)}`], frontmatterRaw: {} };
  }
  return { ...base, ...normalizeDocumentMetadata(fields, type), frontmatterRaw: fields };
}

export function normalizeDocumentMetadata(fields: Record<string, unknown>, type: DocumentKindId): { metadata: ContentMetadata; issues: string[] } {
  const issues: string[] = [];
  const definition = getDocumentKindDefinition(type);
  const { schemas, defaults } = definition.fields;
  const metadata: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(schemas)) {
    if (fields[key] === undefined && !(key in defaults) && !(definition.capabilities.publishable && ["publication", "publishedAt"].includes(key))) continue;
    if (key === "display" && !definition.capabilities.comments) {
      issues.push(`${type}.display 仅适用于支持展示选项的文档。`);
      continue;
    }
    try { metadata[key] = schema.parse(fields[key]) ?? defaults[key]; }
    catch (error) { issues.push(`${type}.${key}：${errorMessage(error)}`); metadata[key] = defaults[key]; }
  }
  if (["project", "graph", "roadmap"].includes(type) && fields.name !== undefined) issues.push(`${type}.name 已移除，请使用 title。`);
  if (fields.description !== undefined) issues.push(`${type}.description 已移除，请使用 summary。`);
  if ((type === "note" || type === "diary") && fields.excerpt !== undefined) issues.push(`${type}.excerpt 已移除，请使用 summary。`);
  return { metadata: metadata as unknown as ContentMetadata, issues };
}

function errorMessage(error: unknown): string {
  return error instanceof ZodError ? error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`.trim()).join("；") : error instanceof Error ? error.message : String(error);
}
