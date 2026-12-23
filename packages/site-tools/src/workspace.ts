import fs from "node:fs";
import path from "node:path";
import {
  assertDocumentIdentities, assertNoteCategoryReferences, assertSiteViews, contentSummary, documentRefKey, planSiteRoutes,
  getPublishableDocumentKinds, isCalendarDate, parseDocumentEnvelope, parseSiteConfig, parsePhotos, parseFriends, parseTemplateManifest,
  resolveSitePresentation, siteDocumentReferences, sitePathKey, siteRouteKeys, siteViewRenderers, type SiteConfig, type Photo, type SiteWorkspaceData, type Friend,
  type TemplateManifest, type ContentSummary, type DocumentEnvelope,
} from "@jas/content-core";
import { contentVersion, markdownFiles, workspaceFile } from "./files";

export const SITE_FILE = "content/site.json";
export const PHOTO_FILE = "content/photography/photos.json";
export const FRIENDS_FILE = "content/friends.json";
export const TEMPLATE_MANIFEST_FILE = "content/template-manifest.json";

function readJsonSnapshot(file: string, missing?: { value: unknown }) {
  let bytes: Buffer;
  try { bytes = fs.readFileSync(file); }
  catch (error) {
    if (missing && (error as NodeJS.ErrnoException).code === "ENOENT") return { value: missing.value, version: "" };
    throw error;
  }
  return { value: JSON.parse(bytes.toString("utf8")) as unknown, version: contentVersion(bytes) };
}

function readSiteSnapshot(root: string, options?: { draft?: boolean }) {
  const { value, version } = readJsonSnapshot(workspaceFile(root, SITE_FILE));
  return { value: parseSiteConfig(value, options), version };
}

export function readSite(root = process.cwd(), options?: { draft?: boolean }): SiteConfig { return readSiteSnapshot(root, options).value; }

function assertLocalAssetFile(root: string, src: string) {
  if (src.startsWith("/") && !fs.statSync(workspaceFile(root, `public${src}`)).isFile()) throw new Error(`素材不是普通文件：${src}`);
}

export function assertPhotoAssets(root: string, photos: readonly Photo[]) {
  for (const photo of photos) for (const image of photo.images) assertLocalAssetFile(root, image.src);
}

export function readPhotosSnapshot(root: string) {
  const { value, version } = readJsonSnapshot(workspaceFile(root, PHOTO_FILE));
  const photos = parsePhotos(value);
  assertPhotoAssets(root, photos);
  return { value: photos, version };
}

export function readPhotos(root = process.cwd()): Photo[] { return readPhotosSnapshot(root).value; }

export function readFriendsSnapshot(root: string) {
  const { value, version } = readJsonSnapshot(workspaceFile(root, FRIENDS_FILE, true), { value: [] });
  return { value: parseFriends(value), version };
}

export function readFriends(root = process.cwd()): Friend[] { return readFriendsSnapshot(root).value; }

export function readTemplateManifest(root = process.cwd()): TemplateManifest {
  return parseTemplateManifest(JSON.parse(fs.readFileSync(workspaceFile(root, TEMPLATE_MANIFEST_FILE), "utf8")));
}

export interface WorkspaceDocument { relative: string; legacySlug: string; raw: string; envelope: DocumentEnvelope }

export function workspaceDocuments(root: string): WorkspaceDocument[] {
  return getPublishableDocumentKinds().flatMap((definition) => markdownFiles(root, `content/${definition.storage.directory}`, definition.storage.recursive).map((file) => {
    const raw = fs.readFileSync(workspaceFile(root, file), "utf8");
    const legacySlug = path.relative(`content/${definition.storage.directory}`, file).replace(/\\/g, "/").replace(/\.md$/i, "");
    const relative = file.replace(/\\/g, "/");
    return { relative, legacySlug, raw, envelope: parseDocumentEnvelope({ kind: definition.id, raw, storagePath: relative, slug: legacySlug }) };
  }));
}

export function workspaceRoutePlan(root: string, site: SiteConfig, manifest: TemplateManifest, content: readonly ContentSummary[], photos: readonly Photo[]) {
  assertSiteViews(site, manifest, content);
  const presentation = resolveSitePresentation(site, manifest, content);
  const photoCount = presentation.views.some(({ renderer }) => renderer === "photography") ? photos.filter(({ publication }) => publication === "published").length : 0;
  const plan = planSiteRoutes(site, presentation, content, photoCount);
  const fixedPaths = Object.values(siteViewRenderers).flatMap((renderer) => "path" in renderer ? [renderer.path] : []);
  const routes = new Set([...fixedPaths, ...plan.canonical, ...plan.redirects.keys()].map(sitePathKey));
  const outputs = new Set([...routes].flatMap(siteRouteKeys));
  for (const route of routes) {
    for (let prefix = path.posix.dirname(route); prefix !== "/"; prefix = path.posix.dirname(prefix)) {
      outputs.add(prefix);
    }
  }
  const assets = workspaceFile(root, "public", true);
  if (fs.existsSync(assets)) for (const file of fs.readdirSync(assets, { recursive: true, withFileTypes: true })) {
    if (file.isDirectory()) continue;
    const relative = path.relative(assets, path.join(file.parentPath ?? file.path, file.name)).replace(/\\/g, "/");
    const address = `/${relative}`;
    const routerPayload = file.name.startsWith("__next.") && routes.has(sitePathKey(`/${path.posix.dirname(relative)}`));
    if (outputs.has(sitePathKey(address)) || routerPayload || /^(?:_next|pagefind)(?:\/|$)|^(?:deployment|route-aliases)\.json$|(?:^|\/)__empty_static_params__(?:\/|\.|$)/i.test(relative)) throw new Error(`公开地址与素材冲突：public/${relative}`);
  }
  return { ...plan, presentation };
}

function readWorkspace(root: string) {
  const { value: site, version: siteVersion } = readSiteSnapshot(root);
  const { value: photos, version: photoVersion } = readPhotosSnapshot(root);
  const { value: friends, version: friendsVersion } = readFriendsSnapshot(root);
  const templateManifest = readTemplateManifest(root);
  const all = workspaceDocuments(root);
  assertDocumentIdentities(all.map((item) => item.envelope));
  const content = all.map(({ envelope }) => contentSummary(envelope));
  const data: SiteWorkspaceData = { site, photos, friends, templateManifest, content, siteVersion, photoVersion, friendsVersion };
  return { data, all };
}

export function loadWorkspace(root: string): SiteWorkspaceData {
  const { data } = readWorkspace(root);
  assertSiteViews(data.site, data.templateManifest, data.content);
  return data;
}

export function validateWorkspace(root: string) {
  const { data, all } = readWorkspace(root);
  for (const src of [data.site.background?.desktop, data.site.background?.mobile]) if (src) assertLocalAssetFile(root, src);
  assertNoteCategoryReferences(data.site.noteCategories, data.content.filter((item) => item.ref.kind === "note" && item.publication === "published").map((item) => ({ path: item.path, category: item.category })));
  const refs = new Set(data.content.map(({ ref }) => documentRefKey(ref)));
  for (const { relative, envelope } of all) {
    for (const related of envelope.metadata.related ?? []) if (!refs.has(documentRefKey(related))) throw new Error(`${relative}：related 引用了不存在的内容 ${documentRefKey(related)}`);
    const published = envelope.metadata.publication === "published";
    const blockers = envelope.issues.filter((issue) => issue.level === "blocking" || published && issue.level === "error");
    if (blockers.length) throw new Error(`${relative}：${blockers.map((issue) => issue.message).join("；")}`);
    if (!published) continue;
    if (envelope.kind === "page" && !envelope.metadata.title.trim()) throw new Error(`独立页面必须填写标题：${relative}`);
    const item = contentSummary(envelope);
    if (envelope.kind === "diary" && !isCalendarDate(item.date ?? "")) throw new Error(`考研日志日期无效：${relative}`);
    const cover = envelope.metadata.display?.cover;
    if (cover) assertLocalAssetFile(root, cover.src);
  }
  return workspaceRoutePlan(root, data.site, data.templateManifest, data.content, data.photos);
}

export function checkDocumentDeletion(root: string, relative: string, draftSite?: SiteConfig): void {
  const target = workspaceFile(root, relative);
  const prefix = path.relative(root, target).replace(/\\/g, "/");
  const all = workspaceDocuments(root);
  const deleting = new Set(all.filter((document) => document.relative === prefix || document.relative.startsWith(`${prefix}/`)).map(({ envelope }) => envelope.id));
  for (const site of [readSite(root), draftSite]) {
    if (site && siteDocumentReferences(site).some(({ id }) => deleting.has(id))) throw new Error("导航或展示页仍引用待删除文档，请先移除引用并保存。");
  }
  for (const { relative: source, envelope } of all) if (!deleting.has(envelope.id) && envelope.metadata.related?.some((related) => deleting.has(related.id))) throw new Error(`请先移除相关文章引用：${source}`);
}
