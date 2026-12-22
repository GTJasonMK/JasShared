import type { ContentCollection, ContentRef, PublishableDocumentKind, TemplateManifest } from "../types";
import { documentListProjection } from "../document/projection";
import { documentPublicHref } from "../document/routes";
import type { DocumentEnvelope } from "../document/types";
import { documentSection, type SiteConfig } from "./config";

export interface CollectionDocument extends ContentRef {
  id: string;
  kind: PublishableDocumentKind;
  slug: string;
  title: string;
  summary: string;
  category?: string;
  tags?: string[];
  date?: string;
  publishedAt?: string;
  href?: string;
}

export function collectionDocumentProjection(document: DocumentEnvelope): CollectionDocument {
  if (document.kind === "markdown") throw new Error("普通 Markdown 文档没有公开栏目。");
  const item = documentListProjection(document);
  return { id: document.id, kind: document.kind, slug: item.slug, title: item.title, summary: item.summary, category: item.category, tags: item.tags, date: item.date, publishedAt: item.publishedAt, href: documentPublicHref(document) };
}

export function resolveSiteCollectionItems(site: SiteConfig, manifest: TemplateManifest, collection: ContentCollection, documents: readonly DocumentEnvelope[]): CollectionDocument[] {
  const template = manifest.templates.find((item) => item.id === collection.templateId);
  if (!template) throw new Error(`未找到栏目模板：${collection.templateId}`);
  const candidates = documents.filter((document) => document.kind !== "markdown" && template.kinds.includes(document.kind)).map(collectionDocumentProjection);
  if (!collection.rule?.includeDescendants || !collection.rule.categories?.length) return resolveCollectionItems(collection, candidates);
  const expanded = new Set(collection.rule.categories);
  let changed = true;
  while (changed) {
    changed = false;
    for (const category of site.noteCategories) if (category.parentId && expanded.has(category.parentId) && !expanded.has(category.id)) { expanded.add(category.id); changed = true; }
  }
  return resolveCollectionItems({ ...collection, rule: { ...collection.rule, categories: [...expanded] } }, candidates);
}

export function visibleDocumentIds(site: SiteConfig, manifest: TemplateManifest, documents: readonly DocumentEnvelope[]): Set<string> {
  const visible = new Set(documents.filter((document) => document.kind !== "markdown" && (!documentSection(document.kind) || site.sections[documentSection(document.kind)!]?.enabled)).map((document) => document.id));
  for (const item of site.navigation) if (item.visible && item.target.startsWith("document:")) visible.add(item.target.slice(9));
  for (const collection of site.collections ?? []) if (collection.enabled) for (const item of resolveSiteCollectionItems(site, manifest, collection, documents)) visible.add(item.id);
  return visible;
}

export function resolveCollectionItems(collection: ContentCollection, documents: readonly CollectionDocument[]): CollectionDocument[] {
  const byRef = new Map(documents.map((document) => [refKey(document), document]));
  const seen = new Set<string>();
  const manual = [...collection.manualItems].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.order - b.order).flatMap((item) => {
    const key = refKey(item.ref); const document = byRef.get(key);
    if (!document || seen.has(key)) return [];
    seen.add(key); return [document];
  });
  const rule = documents.filter((document) => !seen.has(refKey(document)) && matchesRule(collection.rule, document));
  return [...manual, ...rule];
}

export function refKey(ref: { kind: string; id: string }): string {
  return `${ref.kind}:${ref.id}`;
}

function matchesRule(rule: ContentCollection["rule"], document: CollectionDocument): boolean {
  if (!rule) return false;
  const kinds = rule?.kinds;
  if (kinds?.length && !kinds.includes(document.kind)) return false;
  if (rule.categories?.length && !rule.categories.includes(document.category ?? "")) return false;
  if (rule.tags?.length) {
    const tags = new Set(document.tags ?? []);
    const matches = rule.tags.map((tag) => tags.has(tag));
    if (rule.tagMode === "all" ? matches.some((matched) => !matched) : !matches.some(Boolean)) return false;
  }
  return Boolean(kinds?.length || rule.categories?.length || rule.tags?.length);
}
