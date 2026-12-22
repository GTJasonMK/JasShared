import { z } from "zod";
import { parseGraphDocument } from "../graph-document";
import { parseRoadmapItemsFromContent } from "../roadmap-content";
import { categoryField, commonDocumentFields, diaryTimeField, roadmapStatusField, techStackField, textField, textListField } from "../document/field-schemas";
import type { DocumentKindDefinition } from "../document/registry-types";
import type { DocumentKindId } from "../document/types";

const fields = (extension: Record<string, z.ZodType> = {}, defaults: Record<string, unknown> = {}) => ({ common: Object.keys(commonDocumentFields), extension: Object.keys(extension), schemas: { ...commonDocumentFields, ...extension }, defaults: { title: "", summary: "", date: undefined, ...defaults } });
const markdownBody: DocumentKindDefinition["parseBody"] = (body) => ({ model: body, issues: [] });

export const builtinDocumentKinds: Record<DocumentKindId, DocumentKindDefinition> = {
  note: {
    id: "note", defaultTemplateId: "note-standard", label: "学习笔记", storage: { directory: "notes", recursive: true },
    route: { segment: "notes", detailMode: "file", slugPolicy: "path", reservedPrefixes: ["page/"] },
    capabilities: { publishable: true, list: true, detail: true, search: true, categories: true, comments: true, series: true, related: true },
    fields: fields({ category: categoryField }, { date: "", tags: [], category: undefined }),
    parseBody: markdownBody,
  },
  project: {
    id: "project", defaultTemplateId: "project-opensource", label: "开源项目", storage: { directory: "projects", recursive: true },
    route: { segment: "projects", detailMode: "file", slugPolicy: "path" },
    capabilities: { publishable: true, list: true, detail: true, search: true, categories: false, comments: false, series: false, related: true },
    fields: fields({ github: textField, demo: textField, techStack: techStackField }, { github: "", demo: undefined, tags: [], techStack: undefined }),
    parseBody: markdownBody,
  },
  diary: {
    id: "diary", defaultTemplateId: "diary-standard", label: "考研日志", storage: { directory: "diary", recursive: true },
    route: { segment: "diary", detailMode: "aggregate", slugPolicy: "path" },
    capabilities: { publishable: true, list: true, detail: true, search: true, categories: false, comments: false, series: false, related: true },
    fields: fields({ time: diaryTimeField, mood: textField, weather: textField, location: textField, companions: textListField }, { date: "", tags: [], time: "", mood: undefined, weather: undefined, location: undefined, companions: [] }),
    parseBody: markdownBody,
  },
  roadmap: {
    id: "roadmap", defaultTemplateId: "roadmap-standard", label: "我的规划", storage: { directory: "roadmaps", recursive: true },
    route: { segment: "roadmap", detailMode: "file", slugPolicy: "path" },
    capabilities: { publishable: true, list: true, detail: true, search: true, categories: false, comments: false, series: false, related: true },
    fields: fields({ status: roadmapStatusField }, { status: undefined }),
    parseBody: (body) => ({ model: parseRoadmapItemsFromContent(body), issues: [] }),
  },
  graph: {
    id: "graph", defaultTemplateId: "graph-standard", label: "知识图谱", storage: { directory: "graphs", recursive: true },
    route: { segment: "graphs", detailMode: "file", slugPolicy: "path" },
    capabilities: { publishable: true, list: true, detail: true, search: true, categories: false, comments: false, series: false, related: true },
    fields: fields(),
    parseBody: (body) => {
      const parsed = parseGraphDocument(body);
      return { model: parsed.graphData, issues: parsed.error ? [{ level: "error", code: "document.body.graph", message: parsed.error, field: "body" }] : [] };
    },
  },
  page: {
    id: "page", defaultTemplateId: "page-standard", label: "独立页面", storage: { directory: "pages", recursive: true },
    route: { segment: "pages", detailMode: "page", slugPolicy: "path" },
    capabilities: { publishable: true, list: false, detail: true, search: true, categories: false, comments: true, series: false, related: true },
    fields: fields(),
    parseBody: markdownBody,
  },
  markdown: {
    id: "markdown", defaultTemplateId: "markdown-standard", label: "文档", storage: { directory: "", recursive: true },
    route: { segment: "", detailMode: "file", slugPolicy: "path" },
    capabilities: { publishable: false, list: false, detail: false, search: false, categories: false, comments: false, series: false, related: false },
    fields: { ...fields(), schemas: { ...commonDocumentFields, publication: commonDocumentFields.publication.optional() }, defaults: { title: "", date: undefined } },
    parseBody: markdownBody,
  },
};
