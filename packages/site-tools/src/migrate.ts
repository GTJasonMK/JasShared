import fs from "node:fs";
import path from "node:path";
import { parseSiteConfig, parsePhotos, parseTemplateManifest, refKey, stableDocumentId, type SiteConfig, type TemplateManifest } from "@jas/content-core";
import { migrateSiteConfig } from "@jas/content-core/site/migration";
import { fileVersion, withWorkspaceLock, workspaceFile } from "./files";
import { planDocumentMigrations } from "./document-migrate";
import { applyMigrationFiles, migrationDigest, type MigrationFile } from "./migration-journal";
import { FRIENDS_FILE, SITE_FILE, TEMPLATE_MANIFEST_FILE, PHOTO_FILE } from "./workspace";

const DEFAULT_TEMPLATE_MANIFEST: TemplateManifest = parseTemplateManifest({ version: 1, templates: [
  { id: "article-list", label: "文章列表", kind: "collection", kinds: ["note", "page"], capabilities: { pagination: true, categoryFilter: true, tagFilter: true, series: true, related: true }, fields: ["title", "summary", "pageSize", "rule", "manualItems"] },
  { id: "project-list", label: "项目列表", kind: "collection", kinds: ["project"], capabilities: { pagination: true, tagFilter: true }, fields: ["title", "summary", "pageSize", "rule", "manualItems"] },
  { id: "friends-grid", label: "友链网格", kind: "collection", kinds: ["page"], capabilities: { pagination: false }, fields: ["title", "summary"] },
  { id: "article-detail", label: "文章详情", kind: "detail", kinds: ["note", "page"], capabilities: { series: true, related: true }, fields: ["display"] },
  { id: "page-standard", label: "独立页面", kind: "page", kinds: ["page"], capabilities: { pagination: false }, fields: ["display"] },
] });

function migrateTemplateManifest(value: unknown): TemplateManifest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return parseTemplateManifest(value);
  const raw = value as Record<string, unknown>;
  const templates = Array.isArray(raw.templates) ? raw.templates.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const template = { ...(value as Record<string, unknown>) };
    if (template.kinds === undefined && Array.isArray(template.contentTypes)) template.kinds = template.contentTypes;
    delete template.contentTypes;
    if (Array.isArray(template.fields)) template.fields = [...new Set(template.fields.map((key) => key === "name" ? "title" : key === "description" || key === "excerpt" ? "summary" : key))];
    return template;
  }) : raw.templates;
  return parseTemplateManifest({ ...raw, templates });
}

export async function migrateWorkspace(root: string, backupDirectory: string, site?: SiteConfig, options: { editorStateDirectory?: string } = {}): Promise<string[]> {
  return withWorkspaceLock(root, () => {
    const canonicalRoot = fs.realpathSync(root);
    const { files, documents, resolveRef } = planDocumentMigrations(root);
    const previousFriend = documents.find((document) => document.kind === "page" && document.slug === "friends")?.id ?? stableDocumentId("page", "friends");
    const resolveSiteRef: typeof resolveRef = (kind, slug) => kind === "page" && slug === "friends" ? { kind, id: previousFriend } : resolveRef(kind, slug);
    const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
    const plan = (relative: string, next: string, before: string | null, destination = workspaceFile(root, relative, true)) => files.push({ relative, destination, before: before === null ? null : migrationDigest(before), next });
    const read = (file: string) => fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    const sitePath = workspaceFile(root, SITE_FILE, true);
    const backupSite = path.join(backupDirectory, SITE_FILE);
    const previousVersion = fs.existsSync(backupSite) ? fileVersion(backupSite) : fs.existsSync(sitePath) ? fileVersion(sitePath) : undefined;
    const siteRaw = read(sitePath);
    let config = siteRaw !== null ? migrateSiteConfig(JSON.parse(siteRaw), { resolveRef: resolveSiteRef }) : parseSiteConfig(site);
    if (config.navigation.some((item) => item.target === `document:${previousFriend}`) && !(config.collections ?? []).some((collection) => collection.id === "friends")) {
      config = parseSiteConfig({ ...config, collections: [...(config.collections ?? []), { id: "friends", slug: "friends", title: "友链", description: "常去的博客与站点。", enabled: true, templateId: "friends-grid", pageSize: 24, manualItems: [] }], navigation: config.navigation.map((item) => item.target === `document:${previousFriend}` ? { ...item, target: "collection:friends" } : item) });
    }
    const ids = new Set(documents.map((document) => document.id));
    const refs = new Set(documents.map((document) => refKey(document)));
    for (const item of config.navigation) if (item.target.startsWith("document:") && !ids.has(item.target.slice(9))) throw new Error(`迁移导航引用不存在：${item.target}`);
    for (const collection of config.collections ?? []) for (const item of collection.manualItems) if (!refs.has(refKey(item.ref))) throw new Error(`迁移栏目引用不存在：${refKey(item.ref)}`);
    const photoPath = workspaceFile(root, PHOTO_FILE, true);
    const photoRaw = read(photoPath);
    const old: Array<Record<string, unknown>> = photoRaw === null ? [] : JSON.parse(photoRaw);
    plan(PHOTO_FILE, json(parsePhotos(old.map((photo) => ({ ...photo, publication: photo.publication ?? "published" })))), photoRaw);
    const templatePath = workspaceFile(root, TEMPLATE_MANIFEST_FILE, true);
    const templateRaw = read(templatePath);
    plan(TEMPLATE_MANIFEST_FILE, json(templateRaw === null ? DEFAULT_TEMPLATE_MANIFEST : migrateTemplateManifest(JSON.parse(templateRaw))), templateRaw);
    const friendsPath = workspaceFile(root, FRIENDS_FILE, true);
    const friendsRaw = read(friendsPath);
    plan(FRIENDS_FILE, friendsRaw ?? "[]\n", friendsRaw);
    const siteNext = json(config);
    plan(SITE_FILE, siteNext, siteRaw);
    if (options.editorStateDirectory) {
      const file = path.join(options.editorStateDirectory, "editor-drafts.json");
      if (fs.existsSync(file)) {
        const raw = fs.readFileSync(file, "utf8");
        const records: unknown = JSON.parse(raw);
        if (!records || typeof records !== "object" || Array.isArray(records)) throw new Error("编辑器恢复记录格式无效，原始文件已保留。");
        let updated = false;
        for (const [key, value] of Object.entries(records)) {
          if (key !== `site:${canonicalRoot}` && !key.startsWith(`site-backup:${canonicalRoot}:`)) continue;
          if (!value || typeof value !== "object" || Array.isArray(value) || !("site" in value)) throw new Error("站点恢复草稿格式无效，原始文件已保留。");
          const draft = value as Record<string, unknown>;
          const next: Record<string, unknown> = { ...draft, site: migrateSiteConfig(draft.site, { draft: true, resolveRef: resolveSiteRef }), ...(draft.templateManifest === undefined ? {} : { templateManifest: migrateTemplateManifest(draft.templateManifest) }) };
          if (key === `site:${canonicalRoot}` && draft.siteVersion === previousVersion) next.siteVersion = migrationDigest(siteNext);
          if (JSON.stringify(next) === JSON.stringify(draft)) continue;
          Object.assign(records, { [key]: next });
          updated = true;
        }
        plan("editor-drafts.json", updated ? json(records) : raw, raw, file);
      }
    }
    return applyMigrationFiles(root, backupDirectory, files);
  });
}
