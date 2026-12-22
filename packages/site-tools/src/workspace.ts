import fs from "node:fs";
import path from "node:path";
import { assertDocumentIdentities, assertNoteCategoryReferences, documentListProjection, getPublishableDocumentKinds, isCalendarDate, parseDocumentEnvelope, parseSiteConfig, parsePhotos, parseFriends, parseTemplateManifest, readPublication, refKey, templateById, type SiteConfig, type Photo, type SiteWorkspaceData, type Friend, type TemplateManifest, type ContentSummary, type DocumentEnvelope } from "@jas/content-core";
import { fileVersion, markdownFiles, workspaceFile } from "./files";

export const SITE_FILE = "content/site.json";
export const PHOTO_FILE = "content/photography/photos.json";
export const FRIENDS_FILE = "content/friends.json";
export const TEMPLATE_MANIFEST_FILE = "content/template-manifest.json";

export function readSite(root = process.cwd()): SiteConfig { return parseSiteConfig(JSON.parse(fs.readFileSync(workspaceFile(root, SITE_FILE), "utf8"))); }

export function readPhotos(root = process.cwd()): Photo[] {
  const photos = parsePhotos(JSON.parse(fs.readFileSync(workspaceFile(root, PHOTO_FILE), "utf8")));
  for (const photo of photos) for (const image of photo.images) {
    if (image.src.startsWith("/")) {
      const file = workspaceFile(root, `public${image.src}`);
      if (!fs.statSync(file).isFile()) throw new Error(`摄影图片不是普通文件：${image.src}`);
    }
  }
  return photos;
}

export function readFriends(root = process.cwd()): Friend[] { const file = workspaceFile(root, FRIENDS_FILE, true); return fs.existsSync(file) ? parseFriends(JSON.parse(fs.readFileSync(file, "utf8"))) : []; }
export function readTemplateManifest(root = process.cwd()): TemplateManifest { const file = workspaceFile(root, TEMPLATE_MANIFEST_FILE, true); return fs.existsSync(file) ? parseTemplateManifest(JSON.parse(fs.readFileSync(file, "utf8"))) : { version: 1, templates: [] }; }

export interface WorkspaceDocument { relative: string; legacySlug: string; raw: string; envelope: DocumentEnvelope }

export function workspaceDocuments(root: string): WorkspaceDocument[] {
  return getPublishableDocumentKinds().flatMap((definition) => markdownFiles(root, `content/${definition.storage.directory}`, definition.storage.recursive).map((file) => {
    const raw = fs.readFileSync(workspaceFile(root, file), "utf8");
    const legacySlug = path.relative(`content/${definition.storage.directory}`, file).replace(/\\/g, "/").replace(/\.md$/i, "");
    const relative = file.replace(/\\/g, "/");
    return { relative, legacySlug, raw, envelope: parseDocumentEnvelope({ kind: definition.id, raw, storagePath: relative, slug: legacySlug }) };
  }));
}

function readWorkspace(root: string) {
  const site = readSite(root);
  const photos = readPhotos(root);
  const friends = readFriends(root);
  const templateManifest = readTemplateManifest(root);
  const all = workspaceDocuments(root);
  assertDocumentIdentities(all.map((item) => item.envelope));
  const documents = Object.fromEntries(all.map((item) => [item.relative, readPublication(item.envelope.metadata.publication)]));
  const content: ContentSummary[] = all.map(({ relative, envelope }) => {
    if (envelope.kind === "markdown") throw new Error("博客内容不能使用普通 Markdown 类型。");
    const item = documentListProjection(envelope);
    return { ref: { kind: envelope.kind, id: envelope.id }, path: relative, slug: envelope.slug, routeAliases: envelope.routeAliases, title: item.title, category: item.category, tags: item.tags, publication: documents[relative], date: item.date, publishedAt: item.publishedAt };
  });
  const documentIds = new Set(all.map((item) => item.envelope.id));
  for (const item of site.navigation) if (item.target.startsWith("document:") && !documentIds.has(item.target.slice(9))) throw new Error(`导航引用了不存在的文档：${item.target.slice(9)}`);
  const friendsFile = workspaceFile(root, FRIENDS_FILE, true);
  return { data: { site, photos, friends, templateManifest, content, documents, siteVersion: fileVersion(workspaceFile(root, SITE_FILE)), photoVersion: fileVersion(workspaceFile(root, PHOTO_FILE)), friendsVersion: fs.existsSync(friendsFile) ? fileVersion(friendsFile) : "" }, all };
}

export function loadWorkspace(root: string): SiteWorkspaceData { return readWorkspace(root).data; }

export function validateWorkspace(root: string): void {
  const { data, all } = readWorkspace(root);
  assertNoteCategoryReferences(data.site.noteCategories, data.content.filter((item) => item.ref.kind === "note" && item.publication === "published").map((item) => ({ path: item.path, category: item.category })));
  const refs = new Set(all.map(({ envelope }) => refKey({ kind: envelope.kind, id: envelope.id })));
  for (const { relative, envelope } of all) {
    for (const related of envelope.metadata.related ?? []) if (!refs.has(refKey(related))) throw new Error(`${relative}：related 引用了不存在的内容 ${refKey(related)}`);
  }
  for (const collection of data.site.collections ?? []) {
    const template = templateById(data.templateManifest, collection.templateId);
    if (template.kind !== "collection") throw new Error(`栏目${collection.id}引用的模板不是栏目模板：${collection.templateId}`);
    for (const item of collection.manualItems) {
      if (!refs.has(refKey(item.ref))) throw new Error(`栏目${collection.id}引用了不存在的内容：${refKey(item.ref)}`);
      if (!template.kinds.includes(item.ref.kind)) throw new Error(`栏目${collection.id}的模板不支持内容类型：${item.ref.kind}`);
    }
  }
  for (const { relative, envelope } of all) {
    const published = envelope.metadata.publication === "published";
    const blockers = envelope.issues.filter((issue) => issue.level === "blocking" || published && issue.level === "error");
    if (blockers.length) throw new Error(`${relative}：${blockers.map((issue) => issue.message).join("；")}`);
    if (!published) continue;
    if (envelope.kind === "page" && !envelope.metadata.title.trim()) throw new Error(`独立页面必须填写标题：${relative}`);
    if (envelope.kind === "diary" && !isCalendarDate(documentListProjection(envelope).date ?? "")) throw new Error(`考研日志日期无效：${relative}`);
    const cover = envelope.metadata.display?.cover;
    if (cover?.src.startsWith("/")) {
      const file = workspaceFile(root, `public${cover.src}`);
      if (!fs.statSync(file).isFile()) throw new Error(`文档封面不是普通文件：${relative}`);
    }
  }
}

export function checkDocumentDeletion(root: string, relative: string): void {
  const target = workspaceFile(root, relative);
  const prefix = path.relative(root, target).replace(/\\/g, "/");
  const all = workspaceDocuments(root);
  const deleting = new Set(all.filter((document) => document.relative === prefix || document.relative.startsWith(`${prefix}/`)).map(({ envelope }) => envelope.id));
  const site = readSite(root);
  for (const item of site.navigation) if (item.target.startsWith("document:") && deleting.has(item.target.slice(9))) throw new Error(`请先移除导航项：${item.label}`);
  for (const collection of site.collections ?? []) if (collection.manualItems.some((item) => deleting.has(item.ref.id))) throw new Error(`请先从栏目移除待删除内容：${collection.title}`);
  for (const { relative: source, envelope } of all) if (!deleting.has(envelope.id) && envelope.metadata.related?.some((related) => deleting.has(related.id))) throw new Error(`请先移除相关文章引用：${source}`);
}
