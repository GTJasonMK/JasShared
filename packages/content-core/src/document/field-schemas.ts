import { z } from "zod";
import { parseStringArray, readContentDate, readFrontmatterString } from "../content-common";
import { normalizeDiaryTime } from "../diary-contract";
import { readNoteCategoryId } from "../site/categories";
import { parseDisplay, parseRelated, parseSeries, readPublication } from "./publication";
import { readPublishedAt } from "../publication-time";
import { normalizeRoadmapStatus } from "../roadmap-status";
import { DOCUMENT_KIND_IDS, DOCUMENT_SCHEMA, DOCUMENT_SCHEMA_VERSION } from "./types";
import { isPublishableDocumentKind, isValidDocumentId, isValidDocumentSlug } from "./identity";

export const textField = z.string().optional().transform(readFrontmatterString);
export const textListField = z.array(z.string()).optional().transform(parseStringArray);
export const dateField = z.string().optional().transform(readContentDate);
export const categoryField = z.string().optional().transform(readNoteCategoryId);
export const diaryTimeField = z.string().optional().transform(normalizeDiaryTime);
export const roadmapStatusField = z.enum(["active", "completed", "paused"]).optional().transform(normalizeRoadmapStatus);
export const techStackField = z.array(z.strictObject({ name: z.string().trim().min(1), icon: textField, color: textField })).optional();

const coverField = z.strictObject({ src: z.string(), alt: z.string(), width: z.number().int().positive(), height: z.number().int().positive() });
const displayField = z.strictObject({ cover: coverField.optional(), toc: z.boolean().optional(), comments: z.boolean().optional() }).optional().transform(parseDisplay);
const seriesField = z.strictObject({ id: z.string(), title: z.string().optional(), index: z.number().int().nonnegative().optional() }).optional().transform(parseSeries);
const documentRefField = z.strictObject({ id: z.string().refine(isValidDocumentId), kind: z.enum(DOCUMENT_KIND_IDS).refine(isPublishableDocumentKind) });

export const commonDocumentFields = {
  title: textField,
  summary: textField,
  date: dateField,
  tags: textListField,
  publication: z.enum(["draft", "published"]).transform(readPublication),
  publishedAt: z.string().optional().transform(readPublishedAt),
  display: displayField,
  series: seriesField,
  related: z.array(documentRefField).optional().transform(parseRelated),
};

export const documentIdentityFields = {
  document: z.literal(DOCUMENT_SCHEMA),
  schemaVersion: z.literal(DOCUMENT_SCHEMA_VERSION),
  kind: z.enum(DOCUMENT_KIND_IDS),
  id: z.string().refine(isValidDocumentId, "文档 ID 格式无效。"),
  slug: z.string().refine((value) => isValidDocumentSlug(value), "文档 slug 格式无效。"),
  variantId: z.string().trim().min(1).optional(),
  routeAliases: z.array(z.string().refine((value) => isValidDocumentSlug(value))).optional(),
};
