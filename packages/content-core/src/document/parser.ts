import { parseMarkdownContent, type ParsedContentDocument } from "./source";
import { isPublishableDocumentKind, isValidDocumentId, isValidDocumentSlug, normalizeDocumentSlug, stableDocumentId } from "./identity";
import { getDocumentKindDefinition } from "./registry";
import { DOCUMENT_SCHEMA, DOCUMENT_SCHEMA_VERSION, type CommonDocumentMetadata, type DocumentEnvelope, type DocumentKindId, type DocumentIssue, type DocumentSourceState } from "./types";

const IDENTITY_FIELDS = ["document", "schemaVersion", "kind", "id", "slug", "variantId", "routeAliases"];

export interface ParseDocumentEnvelopeInput {
  kind: DocumentKindId;
  raw: string;
  storagePath: string;
  slug: string;
  id?: string;
}

function issueFromParser(issue: string): DocumentIssue {
  return { level: "error", code: "document.parse", message: issue };
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function buildMetadata(parsed: ParsedContentDocument): CommonDocumentMetadata {
  const metadata = parsed.metadata as unknown as Record<string, unknown>;
  return {
    title: text(metadata.title),
    summary: text(metadata.summary),
    ...(typeof metadata.date === "string" && metadata.date ? { date: metadata.date } : {}),
    tags: Array.isArray(metadata.tags) ? metadata.tags.filter((item): item is string => typeof item === "string") : [],
    ...(metadata.publication === "draft" || metadata.publication === "published" ? { publication: metadata.publication } : {}),
    ...(typeof metadata.publishedAt === "string" ? { publishedAt: metadata.publishedAt } : {}),
    ...(metadata.display && typeof metadata.display === "object" ? { display: metadata.display as CommonDocumentMetadata["display"] } : {}),
    ...(metadata.series && typeof metadata.series === "object" ? { series: metadata.series as CommonDocumentMetadata["series"] } : {}),
    ...(Array.isArray(metadata.related) ? { related: metadata.related.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as Record<string, unknown>;
      if (!isPublishableDocumentKind(row.kind) || typeof row.id !== "string") return [];
      return [{ id: row.id.trim(), kind: row.kind }];
    }) } : {}),
  };
}

function buildFields(parsed: ParsedContentDocument, kind: DocumentKindId): Record<string, unknown> {
  const metadata = parsed.metadata as unknown as Record<string, unknown>;
  return Object.fromEntries(getDocumentKindDefinition(kind).fields.extension.filter((key) => metadata[key] !== undefined).map((key) => [key, metadata[key]]));
}

function buildExtensions(parsed: ParsedContentDocument, kind: DocumentKindId): Record<string, unknown> {
  const { common, extension } = getDocumentKindDefinition(kind).fields;
  const known = new Set([...common, ...extension, ...IDENTITY_FIELDS]);
  return Object.fromEntries(Object.entries(parsed.frontmatterRaw).filter(([key]) => !known.has(key)));
}

function buildSource(parsed: ParsedContentDocument, kind: DocumentKindId): DocumentSourceState {
  return {
    frontmatterRaw: parsed.frontmatterRaw,
    frontmatterBlock: parsed.frontmatterBlock,
    extensions: buildExtensions(parsed, kind),
    hasFrontmatter: parsed.hasFrontmatter,
    hasBom: parsed.hasBom,
    lineEnding: parsed.lineEnding,
  };
}

export function parseDocumentEnvelope(input: ParseDocumentEnvelopeInput): DocumentEnvelope {
  const parsed = parseMarkdownContent(input.raw, input.kind);
  const raw = parsed.frontmatterRaw;
  const definition = getDocumentKindDefinition(input.kind);
  const fallbackSlug = normalizeDocumentSlug(input.slug);
  const hasIdentity = IDENTITY_FIELDS.some((field) => raw[field] !== undefined);
  const normalizedSlug = typeof raw.slug === "string" && raw.slug ? raw.slug : fallbackSlug;
  const metadata = buildMetadata(parsed);
  const fields = buildFields(parsed, input.kind);
  const frontmatterId = typeof raw.id === "string" ? raw.id : undefined;
  const routeAliases = Array.isArray(raw.routeAliases) ? raw.routeAliases.filter((item): item is string => typeof item === "string" && isValidDocumentSlug(item, definition.route.slugPolicy)) : undefined;
  const issues = parsed.issues.map(issueFromParser);
  const blocking = (field: string, message: string) => issues.push({ level: "blocking", code: "document.identity", message, field });
  if (definition.capabilities.publishable || hasIdentity) {
    if (raw.document !== DOCUMENT_SCHEMA) blocking("document", "缺少或不支持文档格式，请执行文档迁移。");
    if (raw.schemaVersion !== DOCUMENT_SCHEMA_VERSION) blocking("schemaVersion", "文档 schemaVersion 无效或不受支持。");
    if (raw.kind !== input.kind) blocking("kind", `文档 kind 必须为 ${input.kind}。`);
    if (!frontmatterId || !isValidDocumentId(frontmatterId)) blocking("id", "文档 id 格式无效或缺失。");
    if (typeof raw.slug !== "string" || !isValidDocumentSlug(raw.slug, definition.route.slugPolicy)) blocking("slug", "文档 slug 格式无效或缺失。");
    if (raw.variantId !== undefined && (typeof raw.variantId !== "string" || !raw.variantId.trim())) blocking("variantId", "文档 variantId 必须为非空字符串。");
    if (raw.routeAliases !== undefined && (!Array.isArray(raw.routeAliases) || routeAliases?.length !== raw.routeAliases.length || new Set(routeAliases).size !== routeAliases?.length || routeAliases?.includes(normalizedSlug))) blocking("routeAliases", "旧地址必须是有效、唯一且不同于当前 slug 的地址。");
  }
  const requestedId = frontmatterId && isValidDocumentId(frontmatterId) ? frontmatterId : input.id;
  const bodyModel = definition.parseBody(parsed.content);
  issues.push(...bodyModel.issues);
  return {
    schema: DOCUMENT_SCHEMA,
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    id: requestedId && isValidDocumentId(requestedId) ? requestedId : stableDocumentId(input.kind, fallbackSlug),
    kind: input.kind,
    ...(typeof raw.variantId === "string" && raw.variantId.trim() ? { variantId: raw.variantId.trim() } : {}),
    storagePath: input.storagePath.replace(/\\/g, "/"),
    slug: normalizedSlug,
    ...(routeAliases?.length ? { routeAliases } : {}),
    metadata,
    fields,
    body: parsed.content,
    model: bodyModel.model,
    source: buildSource(parsed, input.kind),
    issues,
  };
}
