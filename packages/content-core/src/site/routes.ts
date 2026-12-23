import { getDocumentKindDefinition } from "../document";
import { sitePathKey, type SiteConfig } from "./config";
import type { ContentSummary } from "./operations";
import { siteViewPageCount, type SitePresentation } from "./presentation";

export function planSiteRoutes(site: SiteConfig, presentation: SitePresentation, documents: readonly ContentSummary[], publicPhotoCount: number) {
  const owners = new Map<string, string>();
  const canonical = new Set<string>();
  const redirects = new Map<string, string>();
  const claim = (address: string, owner: string) => {
    for (const key of siteRouteKeys(address)) {
      const previous = owners.get(key);
      if (previous) throw new Error(`公开地址冲突：${address}（${previous}、${owner}）`);
      owners.set(key, owner);
    }
  };
  const publicViews = new Map(presentation.views.map((view) => [view.id, view]));
  const timelineCount = presentation.publicIds.size + publicPhotoCount;
  for (const view of site.views) {
    const resolved = publicViews.get(view.id);
    claim(view.path, view.title);
    for (const alias of view.routeAliases ?? []) claim(alias, view.title);
    if (!resolved) continue;
    canonical.add(view.path);
    for (const alias of view.routeAliases ?? []) redirects.set(alias, view.path);
    if (resolved.pagination !== "static") continue;
    const count = siteViewPageCount(resolved, timelineCount);
    for (let page = 2; page <= count; page++) {
      const address = `${view.path}/page/${page}`;
      claim(address, view.title);
      canonical.add(address);
      for (const alias of view.routeAliases ?? []) {
        const old = `${alias}/page/${page}`;
        claim(old, view.title);
        redirects.set(old, address);
      }
    }
  }
  const days = new Set<string>();
  for (const document of documents) {
    const route = getDocumentKindDefinition(document.ref.kind).route;
    const visible = presentation.publicIds.has(document.ref.id);
    if (route.detailMode === "aggregate") {
      if (!visible || !document.date || days.has(document.date)) continue;
      const day = `/${route.segment}/${document.date}`;
      days.add(document.date);
      claim(day, day);
      canonical.add(day);
      continue;
    }
    const address = `/${route.segment}/${document.slug}`;
    claim(address, document.path);
    if (visible) canonical.add(address);
    for (const alias of document.routeAliases ?? []) {
      const old = `/${route.segment}/${alias}`;
      claim(old, document.path);
      if (visible) redirects.set(old, address);
    }
  }
  return { canonical, redirects };
}

export function siteRouteKeys(address: string): string[] {
  const route = sitePathKey(address);
  const output = route === "/" ? "/index" : route;
  return [route, `${output}.html`, `${output}.txt`, ...(route === "/" ? [] : [`${route}/index.html`])];
}
