import type { SiteConfig } from "./config";
import type { Photo } from "./photography";
import type { Publication } from "../document/publication";
import type { Friend, TemplateManifest } from "../types";

export interface ContentSummary { ref: import("../document/publication").ContentRef; path: string; slug: string; routeAliases?: string[]; title: string; category?: string; tags?: string[]; publication: Publication; date?: string; publishedAt?: string }
export interface SiteWorkspaceData { site: SiteConfig; photos: Photo[]; friends?: Friend[]; templateManifest?: TemplateManifest; content?: ContentSummary[]; documents: Record<string, Publication>; siteVersion: string; photoVersion: string; friendsVersion?: string }
export interface PublishState { root: string; phase: string; message: string; sourceSha?: string; deploySha?: string; sourceRun?: number; pagesRun?: number; url?: string; updatedAt: number; pendingCommit?: { parentSha: string; paths: string[]; message: string; blobs: Record<string, string | null> } }
export interface PublishInspection { repo: string; branch: string; changes: string[]; blockers: string[] }
export type SiteToolCommand = "load_workspace" | "save_site" | "save_photos" | "save_friends" | "load_template_manifest" | "import_image" | "import_photo" | "inspect_publication" | "publication_state" | "publish" | "check_document_delete";
