import { parseNoteCategories, type NoteCategory } from "./categories";
import { isPublishableDocumentKind, isValidDocumentId, documentRefKey, type ContentRef } from "../document";
import type { CollectionItem, CollectionRule } from "../types";
import { siteViewRenderers } from "./templates";

export type NavigationTarget = { type: "view"; id: string } | { type: "document"; ref: ContentRef };
export interface NavigationItem { target: NavigationTarget; label: string; visible: boolean }
export interface SiteViewConfig {
  id: string; path: string; title: string; description: string; enabled: boolean; templateId: string;
  pageSize?: number; rule?: CollectionRule; manualItems?: CollectionItem[]; routeAliases?: string[];
}
export interface SiteConfig {
  siteSchemaVersion: 2; name: string; description: string;
  home: { motto: string; description: string };
  footer: string; views: SiteViewConfig[]; navigation: NavigationItem[];
  noteCategories: NoteCategory[];
  background?: { desktop?: string; mobile?: string; alt: string };
  comments: { enabled: boolean; repo: string; repoId: string; category: string; categoryId: string };
}

export function navigationTargetKey(target: NavigationTarget): string {
  return target.type === "view" ? `view:${target.id}` : `document:${documentRefKey(target.ref)}`;
}

export function removeSiteView(site: SiteConfig, id: string): SiteConfig {
  if (site.views.some((view) => view.id === id && view.path === "/")) throw new Error("首页不能移除。");
  return { ...site, views: site.views.filter((view) => view.id !== id), navigation: site.navigation.filter(({ target }) => target.type !== "view" || target.id !== id) };
}

export function validPageSlug(value: string): boolean {
  return /^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u.test(value);
}

const defaults: ReadonlySet<string> = new Set(Object.values(siteViewRenderers).flatMap((renderer) => "path" in renderer ? [renderer.path] : []));
export function isSiteViewPath(value: string): boolean {
  return defaults.has(value) || value.startsWith("/collections/") && validPageSlug(value.slice("/collections/".length));
}
export function sitePathKey(path: string): string { return path.normalize("NFC").toLowerCase().replace(/\/+$/, "") || "/"; }

export function sitePathHref(path: string): string { return path.split("/").map(encodeURIComponent).join("/"); }

function object(input: unknown, label: string, keys: readonly string[]): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error(`${label} 必须为对象。`);
  const row = input as Record<string, unknown>;
  if (Object.keys(row).some((key) => !keys.includes(key))) throw new Error(`${label} 含未支持字段。`);
  return row;
}

function boolean(input: unknown, label: string): boolean {
  if (typeof input !== "boolean") throw new Error(`${label} 必须为布尔值。`);
  return input;
}

function parseRef(value: unknown): ContentRef {
  const { id, kind } = object(value, "文档引用", ["id", "kind"]);
  if (typeof id !== "string" || !isValidDocumentId(id) || !isPublishableDocumentKind(kind)) throw new Error("文档引用无效。");
  return { kind, id };
}

function parseRule(value: unknown): CollectionRule {
  const row = object(value, "展示页筛选规则", ["kinds", "categories", "tags", "tagMode", "includeDescendants"]);
  const { kinds, categories, tags, tagMode, includeDescendants } = row;
  if (kinds !== undefined && (!Array.isArray(kinds) || kinds.some((kind) => !isPublishableDocumentKind(kind)))) throw new Error("展示页内容类型无效。");
  for (const values of [categories, tags]) if (values !== undefined && (!Array.isArray(values) || values.some((entry) => typeof entry !== "string" || !entry.trim()))) throw new Error("展示页分类或标签无效。");
  if (tagMode !== undefined && tagMode !== "any" && tagMode !== "all") throw new Error("展示页标签匹配模式无效。");
  if (includeDescendants !== undefined && typeof includeDescendants !== "boolean") throw new Error("展示页分类范围无效。");
  return {
    ...(kinds === undefined ? {} : { kinds: kinds as CollectionRule["kinds"] }),
    ...(categories === undefined ? {} : { categories: categories as string[] }),
    ...(tags === undefined ? {} : { tags: tags as string[] }),
    ...(tagMode === undefined ? {} : { tagMode }),
    ...(includeDescendants === undefined ? {} : { includeDescendants }),
  };
}

function parseManualItems(value: unknown): CollectionItem[] {
  if (!Array.isArray(value)) throw new Error("展示页手动条目必须为数组。");
  const seen = new Set<string>();
  return value.map((input) => {
    const { ref, pinned, order } = object(input, "手动条目", ["ref", "pinned", "order"]);
    const parsed = parseRef(ref);
    const key = documentRefKey(parsed);
    if (seen.has(key) || typeof pinned !== "boolean" || typeof order !== "number" || !Number.isSafeInteger(order)) throw new Error(`展示页包含重复条目或无效排序：${key}`);
    seen.add(key);
    return { ref: parsed, pinned, order };
  });
}

export function parseSiteConfig(value: unknown, options: { draft?: boolean } = {}): SiteConfig {
  if (!value || typeof value !== "object" || !("siteSchemaVersion" in value) || value.siteSchemaVersion !== 2) throw new Error("站点配置需要 v2 格式，请运行 npm run site:migrate。");
  const text = (input: unknown, label: string, empty = false): string => {
    if (typeof input !== "string" || (!options.draft && !empty && !input.trim())) throw new Error(`${label} 必须填写文本。`);
    return options.draft ? input : input.trim();
  };
  const row = object(value, "站点配置", ["siteSchemaVersion", "name", "description", "home", "footer", "views", "navigation", "comments", "noteCategories", "background"]);
  const home = object(row.home, "首页", ["motto", "description"]);
  if (!Array.isArray(row.views)) throw new Error("展示页必须为数组。");
  const ids = new Set<string>();
  const paths = new Set<string>();
  const views = row.views.map((input): SiteViewConfig => {
    const view = object(input, "展示页", ["id", "path", "title", "description", "enabled", "templateId", "pageSize", "rule", "manualItems", "routeAliases"]);
    const { id, path, templateId, pageSize, routeAliases } = view;
    if (typeof id !== "string" || !validPageSlug(id) || ids.has(id)) throw new Error(`展示页标识无效或重复：${String(id)}`);
    if (typeof path !== "string" || !isSiteViewPath(path)) throw new Error(`展示页地址无效：${String(path)}`);
    if (typeof templateId !== "string" || !templateId.trim()) throw new Error(`展示页 ${path} 缺少模板。`);
    if (pageSize !== undefined && (typeof pageSize !== "number" || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100)) throw new Error(`展示页 ${path} 的每页数量必须为 1 到 100。`);
    if (routeAliases !== undefined && (!Array.isArray(routeAliases) || routeAliases.some((alias) => typeof alias !== "string" || alias === "/" || !isSiteViewPath(alias)))) throw new Error(`展示页 ${path} 含无效旧地址。`);
    ids.add(id);
    for (const address of [path, ...((routeAliases ?? []) as string[])]) {
      const key = sitePathKey(address);
      if (paths.has(key)) throw new Error(`展示页地址冲突：${address}`);
      paths.add(key);
    }
    return {
      id, path, templateId, title: text(view.title, "页面标题"), description: text(view.description, "页面说明", true),
      enabled: boolean(view.enabled, "页面公开状态"),
      ...(pageSize === undefined ? {} : { pageSize }),
      ...(view.rule === undefined ? {} : { rule: parseRule(view.rule) }),
      ...(view.manualItems === undefined ? {} : { manualItems: parseManualItems(view.manualItems) }),
      ...(routeAliases === undefined ? {} : { routeAliases: routeAliases as string[] }),
    };
  });
  if (!views.some((view) => view.path === "/" && view.enabled)) throw new Error("首页必须存在并保持公开。");
  if (!Array.isArray(row.navigation)) throw new Error("导航必须为数组。");
  const seen = new Set<string>();
  const navigation = row.navigation.map((input): NavigationItem => {
    const item = object(input, "导航项", ["target", "label", "visible"]);
    const targetObject = object(item.target, "导航目标", ["type", "id", "ref"]);
    let target: NavigationTarget;
    if (targetObject.type === "view" && typeof targetObject.id === "string" && targetObject.ref === undefined) {
      if (!ids.has(targetObject.id)) throw new Error(`导航引用了不存在的页面：${targetObject.id}`);
      target = { type: "view", id: targetObject.id };
    } else if (targetObject.type === "document" && targetObject.id === undefined) {
      target = { type: "document", ref: parseRef(targetObject.ref) };
    } else throw new Error("导航目标无效。");
    const key = navigationTargetKey(target);
    if (seen.has(key)) throw new Error(`导航目标重复：${key}`);
    seen.add(key);
    return { target, label: text(item.label, "导航名称"), visible: boolean(item.visible, "导航显示") };
  });
  const comments = object(row.comments, "评论", ["enabled", "repo", "repoId", "category", "categoryId"]);
  const enabled = boolean(comments.enabled, "评论开关");
  const parsedComments = { enabled, repo: text(comments.repo, "评论仓库", !enabled), repoId: text(comments.repoId, "评论仓库 ID", !enabled), category: text(comments.category, "评论分类", !enabled), categoryId: text(comments.categoryId, "评论分类 ID", !enabled) };
  if (!options.draft && enabled && !/^[\w.-]+\/[\w.-]+$/.test(parsedComments.repo)) throw new Error("评论仓库必须为 owner/repo。");
  return {
    siteSchemaVersion: 2, name: text(row.name, "站点名称"), description: text(row.description, "站点介绍"), footer: text(row.footer, "页脚"),
    home: { motto: text(home.motto, "首页格言"), description: text(home.description, "首页介绍", true) },
    views, navigation, noteCategories: parseNoteCategories(row.noteCategories, options), comments: parsedComments,
    ...(row.background === undefined ? {} : { background: parseBackground(row.background, options) }),
  };
}

function parseBackground(value: unknown, options: { draft?: boolean }): NonNullable<SiteConfig["background"]> {
  const row = object(value, "背景配置", ["desktop", "mobile", "alt"]);
  const asset = (input: unknown, label: string) => {
    if (input === undefined) return undefined;
    if (typeof input !== "string" || !/^\/(?:media|photography|backgrounds)\/[\p{L}\p{N}_.\/-]+$/u.test(input)) throw new Error(`${label}必须是本地素材地址。`);
    return input;
  };
  const alt = typeof row.alt === "string" ? row.alt.trim() : "";
  if (!options.draft && !alt) throw new Error("背景描述必须填写。");
  return { desktop: asset(row.desktop, "桌面背景"), mobile: asset(row.mobile, "移动背景"), alt };
}
