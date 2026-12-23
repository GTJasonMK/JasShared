import { documentListProjection, documentPublicHref, documentRefKey, getDocumentKindDefinition, type DocumentEnvelope } from "../document";
import { isCalendarDate } from "../content-common";
import { compareDateDescThenSlug } from "../date-sort";
import { readPublication } from "../document/publication";
import { noteCategoryDescendants } from "./categories";
import { navigationTargetKey, sitePathHref, type NavigationItem, type SiteConfig, type SiteViewConfig } from "./config";
import type { ContentSummary } from "./operations";
import type { DocumentListDetails } from "../list-models";
import { siteViewRenderer, templateById, type SiteViewRenderer, type TemplateDescriptor, type TemplateManifest } from "./templates";

export interface ResolvedSiteView extends SiteViewConfig {
  renderer: SiteViewRenderer;
  href: string;
  items: ContentSummary[];
  pagination?: "query" | "static";
}

export interface ResolvedNavigationItem extends Pick<NavigationItem, "target" | "label"> {
  key: string;
  href: string;
  description: string;
  renderer?: SiteViewRenderer;
  kind?: ContentSummary["ref"]["kind"];
}

export function contentSummary(document: DocumentEnvelope): ContentSummary {
  if (document.kind === "markdown") throw new Error("普通 Markdown 无公开文档投影。");
  const item = documentListProjection(document);
  return {
    ref: { kind: document.kind, id: document.id }, path: document.storagePath, slug: document.slug,
    href: documentPublicHref(document), routeAliases: document.routeAliases, title: item.title, summary: item.summary,
    category: item.category, tags: item.tags, publication: readPublication(document.metadata.publication), date: item.date, publishedAt: item.publishedAt, error: item.error, details: item.details,
  };
}

type CardKind = DocumentListDetails["kind"];
function matchesCard<Kind extends CardKind>(details: DocumentListDetails | undefined, kind: Kind): details is Extract<DocumentListDetails, { kind: Kind }> {
  return details?.kind === kind;
}

export function siteListItems<Kind extends CardKind>(view: Pick<ResolvedSiteView, "items">, kind: Kind) {
  return view.items.flatMap(({ ref, details, date, tags, ...item }) => matchesCard(details, kind)
    ? [{ ...item, ...details, id: ref.id, date: date ?? "", tags: tags ?? [] }]
    : []);
}

export function assertSiteViews(site: SiteConfig, manifest: TemplateManifest, documents: readonly ContentSummary[]): void {
  const refs = new Set(documents.map(({ ref }) => documentRefKey(ref)));
  const categories = new Set(site.noteCategories.map(({ id }) => id));
  const singletons = new Set<SiteViewRenderer>();
  for (const view of site.views) {
    const template = templateById(manifest, view.templateId);
    const renderer = siteViewRenderer(template.renderer);
    if (template.renderer === "home" ? view.path !== "/" : !view.path.startsWith("/collections/") && view.path !== renderer.path) throw new Error(`模板 ${template.label} 不支持地址 ${view.path}。`);
    if (!template.kinds.length) {
      if (singletons.has(template.renderer)) throw new Error(`站点只能有一个${template.label}页面。`);
      singletons.add(template.renderer);
    }
    const rule = view.rule;
    const { capabilities, kinds } = template;
    if (view.pageSize !== undefined && !capabilities.pagination || rule && !capabilities.rule || view.manualItems?.length && !capabilities.manualItems) throw new Error(`展示页 ${view.title} 使用了模板不支持的字段。`);
    if (rule?.kinds?.some((kind) => !kinds.includes(kind))) throw new Error(`展示页 ${view.title} 含模板不支持的文档类型。`);
    if (rule?.categories?.length && !capabilities.categoryFilter || rule?.tags?.length && !capabilities.tagFilter) throw new Error(`展示页 ${view.title} 含模板不支持的筛选条件。`);
    if (rule?.categories?.some((id) => !categories.has(id))) throw new Error(`展示页 ${view.title} 引用了不存在的分类。`);
    for (const { ref } of view.manualItems ?? []) {
      if (!kinds.includes(ref.kind) || !refs.has(documentRefKey(ref))) throw new Error(`展示页 ${view.title} 引用了不存在或不支持的文档：${documentRefKey(ref)}`);
    }
  }
  if (!singletons.has("home")) throw new Error("根地址必须使用首页模板。");
  for (const { target } of site.navigation) {
    if (target.type === "document" && !refs.has(documentRefKey(target.ref))) throw new Error(`导航引用了不存在的文档：${documentRefKey(target.ref)}`);
  }
}

function viewItems(site: SiteConfig, view: SiteViewConfig, template: TemplateDescriptor, documents: readonly ContentSummary[]): ContentSummary[] {
  if (!template.kinds.length) return [];
  const candidates = documents.filter(({ ref }) => template.kinds.includes(ref.kind));
  const rule = view.rule;
  const categories = new Set(rule?.categories);
  if (rule?.includeDescendants) {
    for (const id of rule.categories ?? []) for (const child of noteCategoryDescendants(site.noteCategories, id)) categories.add(child);
  }
  const byRef = new Map(candidates.map((document) => [documentRefKey(document.ref), document]));
  const seen = new Set<string>();
  const manual = [...(view.manualItems ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.order - b.order).flatMap(({ ref }) => {
    const key = documentRefKey(ref);
    const document = byRef.get(key);
    if (!document || seen.has(key)) return [];
    seen.add(key);
    return [document];
  });
  const hasRule = !!(rule?.kinds?.length || categories.size || rule?.tags?.length);
  const automatic = candidates.filter((document) => {
    if (seen.has(documentRefKey(document.ref))) return false;
    if (!hasRule) return template.renderer !== "documents";
    if (rule?.kinds?.length && !rule.kinds.includes(document.ref.kind)) return false;
    if (categories.size && !categories.has(document.category ?? "")) return false;
    if (!rule?.tags?.length) return true;
    const matchesTag = (tag: string) => document.tags?.includes(tag) === true;
    return rule.tagMode === "all" ? rule.tags.every(matchesTag) : rule.tags.some(matchesTag);
  });
  if (template.renderer !== "documents") automatic.sort((a, b) => compareDateDescThenSlug({ date: a.date ?? "", slug: a.slug }, { date: b.date ?? "", slug: b.slug }));
  return [...manual, ...automatic];
}

export function resolveSitePresentation(site: SiteConfig, manifest: TemplateManifest, documents: readonly ContentSummary[], preview = false) {
  const candidates = documents.filter((document) => {
    const { capabilities, route } = getDocumentKindDefinition(document.ref.kind);
    return capabilities.detail && (preview || document.publication === "published") && (route.detailMode !== "aggregate" || isCalendarDate(document.date ?? ""));
  });
  const byRef = new Map(candidates.map((doc) => [documentRefKey(doc.ref), doc]));
  const views = new Map<string, ResolvedSiteView>();
  const publicIds = new Set(candidates.filter(({ ref }) => preview || !getDocumentKindDefinition(ref.kind).capabilities.list).map(({ ref }) => ref.id));
  for (const view of site.views) {
    if (!view.enabled && !preview) continue;
    const template = templateById(manifest, view.templateId);
    const items = viewItems(site, view, template, candidates);
    for (const { ref } of items) publicIds.add(ref.id);
    views.set(view.id, {
      ...view, renderer: template.renderer, href: sitePathHref(view.path), items,
      pagination: template.capabilities.pagination ? siteViewRenderer(template.renderer).pagination : undefined,
    });
  }
  const navigation: ResolvedNavigationItem[] = [];
  for (const { target, label, visible } of site.navigation) {
    if (!visible) continue;
    const key = navigationTargetKey(target);
    if (target.type === "view") {
      const view = views.get(target.id);
      if (view) navigation.push({ target, label, key, href: view.href, description: view.description, renderer: view.renderer });
    } else {
      const document = byRef.get(documentRefKey(target.ref));
      if (!document) continue;
      publicIds.add(document.ref.id);
      navigation.push({ target, label, key, href: document.href, description: document.summary, kind: document.ref.kind });
    }
  }
  return { views: [...views.values()], publicIds, navigation };
}

export type SitePresentation = ReturnType<typeof resolveSitePresentation>;
export const DEFAULT_SITE_PAGE_SIZE = 12;
export function siteViewPageSize(view: Pick<ResolvedSiteView, "pageSize" | "pagination">): number | undefined {
  return view.pagination ? view.pageSize ?? DEFAULT_SITE_PAGE_SIZE : undefined;
}
export function siteViewPageCount(view: ResolvedSiteView, timelineCount: number): number {
  const size = siteViewPageSize(view);
  const count = view.renderer === "timeline" ? timelineCount : view.items.length;
  return size === undefined ? 1 : Math.max(1, Math.ceil(count / size));
}

export function siteDocumentReferences(site: SiteConfig): ContentSummary["ref"][] {
  return [
    ...site.navigation.flatMap(({ target }) => target.type === "document" ? [target.ref] : []),
    ...site.views.flatMap(({ manualItems }) => (manualItems ?? []).map(({ ref }) => ref)),
  ];
}
