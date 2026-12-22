import type { z } from "zod";
import type { DocumentIssue, DocumentKindId } from "./types";

export interface DocumentKindStorage {
  directory: string;
  recursive: boolean;
}

export interface DocumentKindRoute {
  segment: string;
  detailMode: "file" | "aggregate" | "page";
  slugPolicy: "segment" | "path";
  reservedPrefixes?: readonly string[];
}

export interface DocumentKindCapabilities {
  publishable: boolean;
  list: boolean;
  detail: boolean;
  search: boolean;
  categories: boolean;
  comments: boolean;
  series: boolean;
  related: boolean;
}

export interface DocumentKindFields {
  common: readonly string[];
  extension: readonly string[];
  schemas: Record<string, z.ZodType>;
  defaults: Record<string, unknown>;
}

export interface DocumentKindDefinition {
  id: DocumentKindId;
  defaultTemplateId: string;
  label: string;
  storage: DocumentKindStorage;
  route: DocumentKindRoute;
  capabilities: DocumentKindCapabilities;
  fields: DocumentKindFields;
  parseBody(body: string): { model: unknown; issues: DocumentIssue[] };
}
