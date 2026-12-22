export type { GraphData } from "@jas/graph-core";
export type { RoadmapStatus } from "./roadmap-status";
export type { RoadmapContentItem as RoadmapItem, RoadmapItemStatus, RoadmapPriority } from "./roadmap-content";
import type { RoadmapStatus } from "./roadmap-status";
import type { ContentRef, PublicationMetadata } from "./document/publication";
import type { PublishableDocumentKind } from "./document/types";

export type { DocumentKindId, PublishableDocumentKind } from "./document/types";
export type { ContentRef } from "./document/publication";
export type LineEnding = "lf" | "crlf";
export const DIARY_DISPLAY_LABEL = "考研日志";
export const DIARY_TIMELINE_LABEL = `${DIARY_DISPLAY_LABEL}时间线`;

interface TextMetadata extends PublicationMetadata { title: string; date: string; summary: string; tags?: string[] }
export interface NoteMetadata extends TextMetadata { category?: string }
export interface DiaryMetadata extends TextMetadata {
  time: string;
  mood?: string;
  weather?: string;
  location?: string;
  companions: string[];
}
export interface TechStackItem { name: string; icon?: string; color?: string }
export interface ProjectMetadata extends PublicationMetadata { title: string; summary: string; github: string; demo?: string; date?: string; tags?: string[]; techStack?: TechStackItem[] }
export interface RoadmapMetadata extends PublicationMetadata { title: string; summary: string; date?: string; status?: RoadmapStatus }
export interface GraphMetadata extends PublicationMetadata { title: string; summary: string; date?: string }
export interface DocMetadata extends PublicationMetadata { title: string; date?: string }
export interface PageMetadata extends DocMetadata { summary: string }
export type ContentMetadata = NoteMetadata | DiaryMetadata | ProjectMetadata | RoadmapMetadata | GraphMetadata | PageMetadata | DocMetadata;

export interface DiaryEntry extends DiaryMetadata {
  id: string;
  tags: string[];
  content: string;
  error?: string;
}
export interface DiaryDay {
  slug: string;
  title: string;
  date: string;
  summary: string;
  tags: string[];
  entryCount: number;
  mood?: string;
  weather?: string;
  location?: string;
  entries: DiaryEntry[];
  error?: string;
}

export interface TemplateCapabilities {
  pagination?: boolean;
  categoryFilter?: boolean;
  tagFilter?: boolean;
  series?: boolean;
  related?: boolean;
}
export interface TemplateDescriptor {
  id: string;
  label: string;
  kind: "collection" | "detail" | "page";
  kinds: PublishableDocumentKind[];
  capabilities: TemplateCapabilities;
  fields: string[];
}
export interface TemplateManifest { version: 1; templates: TemplateDescriptor[] }
export interface CollectionRule {
  kinds?: PublishableDocumentKind[];
  categories?: string[];
  tags?: string[];
  tagMode?: "any" | "all";
  includeDescendants?: boolean;
}
export interface CollectionItem { ref: ContentRef; pinned: boolean; order: number }
export interface ContentCollection {
  id: string;
  slug: string;
  title: string;
  description: string;
  enabled: boolean;
  templateId: string;
  pageSize: number;
  rule?: CollectionRule;
  manualItems: CollectionItem[];
}
export interface Friend {
  id: string;
  name: string;
  url: string;
  description: string;
  avatar?: string;
  order: number;
  publication: PublicationMetadata["publication"];
  publishedAt?: string;
}
