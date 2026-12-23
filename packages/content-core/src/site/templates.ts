import { getPublishableDocumentKinds, isPublishableDocumentKind } from "../document";
import type { PublishableDocumentKind } from "../types";

const kinds = getPublishableDocumentKinds().map(({ id }) => id);
type RendererDefinition = {
  path?: string;
  kinds: readonly PublishableDocumentKind[];
  pagination?: "query" | "static";
  categoryFilter?: boolean;
  tagFilter?: boolean;
};

export const siteViewRenderers = {
  home: { path: "/", kinds: [] },
  notes: { path: "/notes", kinds: ["note"], pagination: "static", categoryFilter: true, tagFilter: true },
  projects: { path: "/projects", kinds: ["project"] },
  diary: { path: "/diary", kinds: ["diary"] },
  graphs: { path: "/graphs", kinds: ["graph"] },
  roadmap: { path: "/roadmap", kinds: ["roadmap"] },
  photography: { path: "/photography", kinds: [] },
  timeline: { path: "/timeline", kinds: [], pagination: "static" },
  friends: { kinds: [] },
  documents: { kinds, pagination: "query", categoryFilter: true, tagFilter: true },
} as const satisfies Record<string, RendererDefinition>;

export type SiteViewRenderer = keyof typeof siteViewRenderers;
export interface TemplateCapabilities { pagination?: boolean; categoryFilter?: boolean; tagFilter?: boolean; rule?: boolean; manualItems?: boolean }
export interface TemplateDescriptor {
  id: string;
  label: string;
  renderer: SiteViewRenderer;
  kinds: PublishableDocumentKind[];
  capabilities: TemplateCapabilities;
}
export interface TemplateManifest { version: 2; templates: TemplateDescriptor[] }

export function siteViewRenderer(renderer: SiteViewRenderer): RendererDefinition { return siteViewRenderers[renderer]; }

const labels: Record<SiteViewRenderer, string> = {
  home: "首页", notes: "学习笔记", projects: "开源项目", diary: "考研日志",
  graphs: "知识图谱", roadmap: "我的规划", photography: "摄影作品", timeline: "发布时间线",
  friends: "友链网格", documents: "文档列表",
};

export function defaultSiteTemplateManifest(): TemplateManifest {
  return {
    version: 2,
    templates: (Object.keys(siteViewRenderers) as SiteViewRenderer[]).map((renderer) => {
      const definition = siteViewRenderer(renderer);
      const capabilities: TemplateCapabilities = {
        ...(definition.pagination ? { pagination: true } : {}),
        ...(definition.kinds.length ? { rule: true, manualItems: true } : {}),
        ...(definition.categoryFilter ? { categoryFilter: true } : {}),
        ...(definition.tagFilter ? { tagFilter: true } : {}),
      };
      return { id: renderer === "friends" ? "friends-grid" : renderer, label: labels[renderer], renderer, kinds: [...definition.kinds], capabilities };
    }),
  };
}

export function parseTemplateManifest(value: unknown): TemplateManifest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("模板清单必须为对象。");
  const row = value as Record<string, unknown>;
  if (row.version !== 2 || !Array.isArray(row.templates)) throw new Error("展示模板需要 v2 清单，请运行站点迁移。");
  if (Object.keys(row).some((key) => !["version", "templates"].includes(key))) throw new Error("模板清单含未支持字段。");
  const ids = new Set<string>();
  const templates = row.templates.map((input): TemplateDescriptor => {
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("模板描述必须为对象。");
    const item = input as Record<string, unknown>;
    if (Object.keys(item).some((key) => !["id", "label", "renderer", "kinds", "capabilities"].includes(key))) throw new Error("模板描述含未支持字段。");
    if (typeof item.id !== "string" || !/^[\p{L}\p{N}_-]+$/u.test(item.id) || ids.has(item.id)) throw new Error(`模板标识无效或重复：${String(item.id)}`);
    if (typeof item.label !== "string" || !item.label.trim() || typeof item.renderer !== "string" || !Object.prototype.hasOwnProperty.call(siteViewRenderers, item.renderer)) throw new Error(`模板 ${item.id} 的名称或渲染器无效。`);
    const renderer = item.renderer as SiteViewRenderer;
    const definition = siteViewRenderer(renderer);
    const rawKinds = item.kinds;
    if (!Array.isArray(rawKinds) || rawKinds.some((kind) => !isPublishableDocumentKind(kind) || !definition.kinds.includes(kind)) || new Set(rawKinds).size !== rawKinds.length || !!rawKinds.length !== !!definition.kinds.length) throw new Error(`模板 ${item.id} 的文档类型无效。`);
    if (!item.capabilities || typeof item.capabilities !== "object" || Array.isArray(item.capabilities)) throw new Error(`模板 ${item.id} 的能力无效。`);
    const supported = {
      pagination: !!definition.pagination, categoryFilter: !!definition.categoryFilter && rawKinds.includes("note"),
      tagFilter: !!definition.tagFilter, rule: !!definition.kinds.length, manualItems: !!definition.kinds.length,
    };
    for (const [key, enabled] of Object.entries(item.capabilities)) {
      if (!Object.prototype.hasOwnProperty.call(supported, key) || typeof enabled !== "boolean" || enabled && !supported[key as keyof typeof supported]) throw new Error(`模板 ${item.id} 不支持能力 ${key}。`);
    }
    ids.add(item.id);
    return { id: item.id, label: item.label.trim(), renderer, kinds: rawKinds as PublishableDocumentKind[], capabilities: item.capabilities };
  });
  return { version: 2, templates };
}

export function templateById(manifest: TemplateManifest, id: string): TemplateDescriptor {
  const template = manifest.templates.find((item) => item.id === id);
  if (!template) throw new Error(`未找到展示模板：${id}`);
  return template;
}
