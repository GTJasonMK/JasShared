import { parseSiteConfig, type SiteConfig } from "./config";
import { isPublishableDocumentKind, stableDocumentId, type LegacyDocumentRefResolver } from "../document";
import type { PublishableDocumentKind } from "../types";

/** 历史结构只在显式迁移中处理。 */
export function migrateSiteConfig(value: unknown, options: { draft?: boolean; resolveRef?: LegacyDocumentRefResolver } = {}): SiteConfig {
  const resolveRef = options.resolveRef ?? ((kind, slug) => ({ kind, id: stableDocumentId(kind, slug) }));
  if (!value || typeof value !== "object" || Array.isArray(value)) return parseSiteConfig(value, options);
  const row = value as Record<string, unknown>;
  const next = { ...row };
  if (row.sections && typeof row.sections === "object" && !Array.isArray(row.sections)) {
    next.sections = Object.fromEntries(Object.entries(row.sections as Record<string, unknown>).map(([id, value]) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return [id, value];
      const section = { ...(value as Record<string, unknown>) };
      if (section.presentationTemplateId === undefined && typeof section.templateId === "string") section.presentationTemplateId = section.templateId;
      delete section.templateId;
      return [id, section];
    }));
  }
  if (Array.isArray(row.collections)) {
    next.collections = row.collections.map((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return value;
      const collection = { ...(value as Record<string, unknown>) };
      if (collection.rule && typeof collection.rule === "object" && !Array.isArray(collection.rule)) {
        const rule = { ...(collection.rule as Record<string, unknown>) };
        if (rule.kinds === undefined && Array.isArray(rule.contentTypes)) rule.kinds = rule.contentTypes;
        delete rule.contentTypes;
        collection.rule = rule;
      }
      if (Array.isArray(collection.manualItems)) collection.manualItems = collection.manualItems.map((item) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) return item;
        const entry = { ...(item as Record<string, unknown>) };
        const ref = entry.ref;
        if (ref && typeof ref === "object" && !Array.isArray(ref)) {
          const source = ref as Record<string, unknown>;
          if (source.id === undefined && source.kind === undefined && typeof source.type === "string" && typeof source.slug === "string" && isPublishableDocumentKind(source.type)) {
            entry.ref = resolveRef(source.type as PublishableDocumentKind, source.slug);
          }
        }
        return entry;
      });
      return collection;
    });
  }
  if (Array.isArray(row.navigation)) {
    next.navigation = row.navigation.map((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return value;
      const item = { ...(value as Record<string, unknown>) };
      if (typeof item.target === "string" && item.target.startsWith("page:")) item.target = `document:${resolveRef("page", item.target.slice(5)).id}`;
      return item;
    });
  }
  const home = row.home;
  if (!home || typeof home !== "object" || Array.isArray(home) || "motto" in home) return parseSiteConfig(next, options);
  const previous = home as Record<string, unknown>;
  const fields = ["heading", "accent", "description", "notesDescription", "projectsDescription"];
  if (Object.keys(previous).some((key) => !fields.includes(key)) || fields.some((key) => typeof previous[key] !== "string")) {
    throw new Error("旧首页配置格式无效，原始内容已保留。");
  }
  return parseSiteConfig({ ...next, home: { motto: `${previous.heading}${previous.accent}`, description: previous.description } }, options);
}
