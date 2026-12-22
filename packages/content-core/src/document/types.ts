import type { DisplayOptions, SeriesMetadata } from "./publication";

export const DOCUMENT_SCHEMA = "jas.document" as const;
export const DOCUMENT_SCHEMA_VERSION = 2 as const;

export const DOCUMENT_KIND_IDS = ["project", "note", "diary", "graph", "roadmap", "page", "markdown"] as const;
export type DocumentKindId = (typeof DOCUMENT_KIND_IDS)[number];
export type PublishableDocumentKind = Exclude<DocumentKindId, "markdown">;

export interface DocumentRef<K extends DocumentKindId = DocumentKindId> {
  id: string;
  kind: K;
}

export interface CommonDocumentMetadata {
  title: string;
  summary: string;
  date?: string;
  tags: string[];
  publication?: "draft" | "published";
  publishedAt?: string;
  display?: DisplayOptions;
  series?: SeriesMetadata;
  related?: DocumentRef<PublishableDocumentKind>[];
}

export interface DocumentSourceState {
  frontmatterRaw: Record<string, unknown>;
  frontmatterBlock: string | null;
  extensions: Record<string, unknown>;
  hasFrontmatter: boolean;
  hasBom: boolean;
  lineEnding: "lf" | "crlf";
}

export type DocumentIssueLevel = "warning" | "error" | "blocking";

export interface DocumentIssue {
  level: DocumentIssueLevel;
  code: string;
  message: string;
  field?: string;
}

export interface DocumentEnvelope<TFields = Record<string, unknown>, TModel = unknown> {
  schema: typeof DOCUMENT_SCHEMA;
  schemaVersion: typeof DOCUMENT_SCHEMA_VERSION;
  id: string;
  kind: DocumentKindId;
  variantId?: string;
  storagePath: string;
  slug: string;
  routeAliases?: string[];
  metadata: CommonDocumentMetadata;
  fields: TFields;
  body: string;
  model: TModel;
  source: DocumentSourceState;
  issues: DocumentIssue[];
}

export interface DocumentListItem {
  ref: DocumentRef;
  kind: DocumentKindId;
  slug: string;
  title: string;
  summary: string;
  date?: string;
  tags: string[];
  publication?: "draft" | "published";
  publishedAt?: string;
  category?: string;
  error?: string;
}

export interface DocumentDetailModel extends DocumentListItem {
  body: string;
  model: unknown;
}

export interface DocumentAddress {
  kind: DocumentKindId;
  slug: string;
}
