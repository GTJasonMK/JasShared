import type { DocumentDetailModel, DocumentEnvelope, DocumentListItem, DocumentKindId } from "./types";
import { getDocumentKindDefinition } from "./registry";
import type { ContentMetadata, DiaryEntry, DiaryMetadata } from "../types";
import { inferDiaryFromFileName } from "../diary-contract";
import { resolveDiaryDisplay } from "../display-metadata";

export function documentEditingMetadata(document: DocumentEnvelope): ContentMetadata {
  return { ...getDocumentKindDefinition(document.kind).fields.defaults, ...document.metadata, ...document.fields } as unknown as ContentMetadata;
}

export function documentIssueMessages(document: DocumentEnvelope): string[] {
  return document.issues.map((issue) => issue.message);
}

export function diaryEntryProjection(document: DocumentEnvelope): DiaryEntry {
  if (document.kind !== "diary") throw new Error("文档不是考研日志。");
  const fileName = document.storagePath.split("/").pop() ?? document.slug;
  const metadata = documentEditingMetadata(document) as DiaryMetadata;
  const inferred = inferDiaryFromFileName(fileName.replace(/\.md$/i, ""));
  const display = resolveDiaryDisplay(fileName, metadata, inferred);
  return { ...metadata, ...display, id: document.id, tags: document.metadata.tags, content: document.body, error: documentIssueMessages(document).join("\n") || undefined };
}

export function documentListProjection(document: DocumentEnvelope): DocumentListItem {
  const fields = document.fields as Record<string, unknown>;
  const fileName = document.storagePath.split("/").pop()?.replace(/\.md$/i, "") || document.slug;
  const diary = document.kind === "diary" ? diaryEntryProjection(document) : undefined;
  return {
    ref: { id: document.id, kind: document.kind },
    kind: document.kind,
    slug: document.slug,
    title: diary?.title || document.metadata.title || fileName,
    summary: document.metadata.summary,
    date: diary?.date || document.metadata.date,
    tags: document.metadata.tags,
    publication: document.metadata.publication,
    publishedAt: document.metadata.publishedAt,
    category: typeof fields.category === "string" ? fields.category : undefined,
    error: document.issues.filter((issue) => issue.level !== "warning").map((issue) => issue.message).join("\n") || undefined,
  };
}

export function documentDetailProjection(document: DocumentEnvelope): DocumentDetailModel {
  return { ...documentListProjection(document), body: document.body, model: document.model };
}

export function isPublishableDocument(document: Pick<DocumentEnvelope, "kind" | "metadata">): boolean {
  return getDocumentKindDefinition(document.kind).capabilities.publishable && document.metadata.publication === "published";
}

export function documentKindLabel(kind: DocumentKindId): string {
  return getDocumentKindDefinition(kind).label;
}
