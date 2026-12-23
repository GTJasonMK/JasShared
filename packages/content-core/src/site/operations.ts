import type { SiteConfig } from "./config";
import type { Photo } from "./photography";
import type { ContentRef, Publication } from "../document/publication";
import type { Friend } from "../types";
import type { TemplateManifest } from "./templates";
import type { DocumentListDetails } from "../list-models";

export interface ContentSummary { ref: ContentRef; path: string; slug: string; href: string; routeAliases?: string[]; title: string; summary: string; category?: string; tags?: string[]; publication: Publication; date?: string; publishedAt?: string; error?: string; details?: DocumentListDetails }
export interface SiteWorkspaceData { site: SiteConfig; photos: Photo[]; friends: Friend[]; templateManifest: TemplateManifest; content: ContentSummary[]; siteVersion: string; photoVersion: string; friendsVersion: string }
export interface PublishState { root: string; phase: string; message: string; sourceSha?: string; deploySha?: string; sourceRun?: number; pagesRun?: number; url?: string; updatedAt: number; pendingCommit?: { parentSha: string; paths: string[]; message: string; blobs: Record<string, string | null> } }
export interface PublishInspection { repo: string; branch: string; changes: string[]; blockers: string[] }
export type SiteToolCommand = "load_workspace" | "save_site" | "save_photos" | "save_friends" | "import_image" | "import_photo" | "inspect_publication" | "publication_state" | "publish" | "check_document_delete";
export const SITE_TOOL_PROTOCOL = 5;
