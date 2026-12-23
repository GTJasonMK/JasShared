import { isPublishableDocumentKind, type ContentRef } from "../document";
import { parseSiteConfig, type SiteConfig } from "./config";
import type { ContentSummary } from "./operations";
import { defaultSiteTemplateManifest, parseTemplateManifest, siteViewRenderer, type SiteViewRenderer, type TemplateManifest } from "./templates";

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label}必须为对象，原始内容已保留。`);
  return value as Record<string, unknown>;
}

const builtin = defaultSiteTemplateManifest();
const oldTemplateId = (id: unknown) => id === "friends-grid" ? id : `legacy-${String(id)}`;

export function migrateTemplateManifest(value: unknown): TemplateManifest {
  if (value === undefined) return builtin;
  const manifest = record(value, "旧模板清单");
  if (manifest.version === 2) return parseTemplateManifest(manifest);
  if (manifest.version !== 1 || !Array.isArray(manifest.templates)) throw new Error("旧模板清单格式无效。");
  const templates = [...builtin.templates];
  for (const source of manifest.templates) {
    const template = record(source, "旧模板");
    if (template.kind === "detail" || template.kind === "page") continue;
    if (template.kind !== "collection" || typeof template.id !== "string" || !Array.isArray(template.fields)) throw new Error("旧栏目模板格式无效。");
    if (template.id === "friends-grid") {
      const index = templates.findIndex((entry) => entry.id === "friends-grid");
      templates[index] = { ...templates[index], label: template.label as string };
      continue;
    }
    const capabilities = record(template.capabilities, "旧栏目模板能力");
    templates.push({
      id: oldTemplateId(template.id), label: template.label as string, renderer: "documents",
      kinds: (template.kinds ?? template.contentTypes) as typeof templates[number]["kinds"],
      capabilities: {
        pagination: true, categoryFilter: capabilities.categoryFilter === true, tagFilter: capabilities.tagFilter === true,
        rule: template.fields.includes("rule"), manualItems: template.fields.includes("manualItems"),
      },
    });
  }
  return parseTemplateManifest({ version: 2, templates });
}

/** 历史结构只在显式迁移中处理。 */
export function migrateSiteConfig(value: unknown, options: { draft?: boolean; documents?: readonly ContentSummary[] } = {}): SiteConfig {
  const row = record(value, "旧站点配置");
  if (row.siteSchemaVersion !== undefined) return parseSiteConfig(row, options);
  const { sections, collections, home, navigation, ...other } = row;
  const sectionMap = record(sections, "旧页面配置");
  const viewIds = new Map<string, string>();
  const documents = options.documents ?? [];
  const resolveSlug = (kind: ContentRef["kind"], slug: string) => {
    const document = documents.find((item) => item.ref.kind === kind && (item.slug === slug || item.routeAliases?.includes(slug)));
    if (!document) throw new Error(`旧文档引用不存在：${kind}/${slug}`);
    return document.ref;
  };
  const views: unknown[] = Object.entries(sectionMap).map(([id, value]) => {
    const template = builtin.templates.find((entry) => entry.id === id);
    const path = template && siteViewRenderer(template.renderer).path;
    if (!path) throw new Error(`未知的旧页面：${id}`);
    const { presentationTemplateId, templateId, pageSize, ...section } = record(value, "旧页面");
    const previousTemplate = presentationTemplateId ?? templateId;
    if (previousTemplate !== undefined && !["article-detail", "page-standard"].includes(String(previousTemplate))) throw new Error(`无法映射旧页面 ${id} 的模板：${String(previousTemplate)}`);
    const viewId = `section-${id}`;
    viewIds.set(id, viewId);
    return { ...section, id: viewId, path, templateId: id, ...(template.capabilities.pagination && pageSize !== undefined ? { pageSize } : {}) };
  });
  if (collections !== undefined && !Array.isArray(collections)) throw new Error("旧栏目必须为数组。");
  for (const value of collections as unknown[] ?? []) {
    const { id, slug, templateId, rule, manualItems, pageSize, ...collection } = record(value, "旧栏目");
    if (typeof id !== "string" || typeof slug !== "string" || typeof templateId !== "string" || !Array.isArray(manualItems)) throw new Error("旧栏目身份或条目无效。");
    const viewId = `collection-${id}`;
    viewIds.set(`collection:${id}`, viewId);
    if (templateId === "friends-grid") {
      if (rule !== undefined || manualItems.length) throw new Error("友链网格包含文档筛选或条目，请先核对旧配置。");
      views.push({ ...collection, id: viewId, path: `/collections/${slug}`, templateId });
      continue;
    }
    const parsedRule = rule === undefined ? undefined : record(rule, "旧栏目规则");
    const ruleKinds = parsedRule?.kinds ?? parsedRule?.contentTypes;
    const nextRule = parsedRule && { ...parsedRule };
    if (nextRule) {
      delete nextRule.contentTypes;
      if (ruleKinds !== undefined) nextRule.kinds = ruleKinds;
    }
    const items = manualItems.map((value) => {
      const item = record(value, "旧栏目条目");
      const ref = record(item.ref, "旧文档引用");
      return { ...item, ref: ref.id === undefined && isPublishableDocumentKind(ref.type) && typeof ref.slug === "string" ? resolveSlug(ref.type, ref.slug) : ref };
    });
    views.push({ ...collection, id: viewId, path: `/collections/${slug}`, templateId: oldTemplateId(templateId), pageSize, rule: nextRule, manualItems: items });
  }
  if (!Array.isArray(navigation)) throw new Error("旧导航必须为数组。");
  const targets = navigation.map((value) => {
    const { target, ...item } = record(value, "旧导航项");
    if (typeof target !== "string") throw new Error("旧导航目标无效。");
    if (target.startsWith("page:")) return { ...item, target: { type: "document", ref: resolveSlug("page", target.slice(5)) } };
    if (target.startsWith("document:")) {
      const document = documents.find(({ ref }) => ref.id === target.slice(9));
      if (!document) throw new Error(`导航引用了不存在的文档：${target.slice(9)}`);
      return { ...item, target: { type: "document", ref: document.ref } };
    }
    const id = viewIds.get(target);
    if (!id) throw new Error(`导航引用了不存在的页面：${target}`);
    return { ...item, target: { type: "view", id } };
  });
  const previous = record(home, "旧首页");
  const fields = ["heading", "accent", "description", "notesDescription", "projectsDescription"];
  if (!("motto" in previous) && (Object.keys(previous).some((key) => !fields.includes(key)) || fields.some((key) => typeof previous[key] !== "string"))) throw new Error("旧首页配置格式无效，原始内容已保留。");
  return parseSiteConfig({
    ...other, siteSchemaVersion: 2, views, navigation: targets,
    home: "motto" in previous ? previous : { motto: `${previous.heading}${previous.accent}`, description: previous.description },
  }, options);
}
