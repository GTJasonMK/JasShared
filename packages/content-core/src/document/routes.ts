import { isValidDocumentSlug, normalizeDocumentSlug } from "./identity";
import { documentListProjection } from "./projection";
import { getDocumentKindDefinition } from "./registry";
import type { DocumentAddress, DocumentEnvelope } from "./types";

export function documentHref(address: DocumentAddress): string {
  const segment = getDocumentKindDefinition(address.kind).route.segment;
  if (!segment) throw new Error(`文档类型没有公开路由：${address.kind}`);
  return `/${segment}/${normalizeDocumentSlug(address.slug).split("/").map(encodeURIComponent).join("/")}`;
}

export function documentPublicSlug(document: DocumentEnvelope): string {
  return getDocumentKindDefinition(document.kind).route.detailMode === "aggregate" ? documentListProjection(document).date ?? "" : document.slug;
}

export function documentPublicHref(document: DocumentEnvelope): string {
  const slug = documentPublicSlug(document);
  return documentHref({ kind: document.kind, slug }) + (document.kind === "diary" ? `#${encodeURIComponent(document.id)}` : "");
}

export function assertDocumentIdentities(documents: readonly DocumentEnvelope[]): void {
  const ids = new Set<string>();
  const addresses = new Map<string, string>();
  for (const document of documents) {
    const id = document.id.toLowerCase();
    if (ids.has(id)) throw new Error(`工作区存在重复文档 ID：${document.id}`);
    ids.add(id);
    const route = getDocumentKindDefinition(document.kind).route;
    for (const slug of [document.slug, ...(document.routeAliases ?? [])]) {
      if (!isValidDocumentSlug(slug, route.slugPolicy) || route.reservedPrefixes?.some((prefix) => slug.toLowerCase() === prefix.replace(/\/$/, "") || slug.toLowerCase().startsWith(prefix))) throw new Error(`文档地址无效或与固定路由冲突：${document.storagePath} ${slug}`);
      const key = `${route.segment}:${slug.toLowerCase()}`;
      if (addresses.has(key)) throw new Error(`文档地址冲突：${document.storagePath} 与 ${addresses.get(key)} (${slug})`);
      addresses.set(key, document.storagePath);
    }
  }
}
