import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";
import { DOCUMENT_KIND_IDS, type DocumentAddress, type DocumentKindId, type DocumentRef, type PublishableDocumentKind } from "./types";

export function normalizeDocumentSlug(value: string): string {
  return value.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").split("/").filter(Boolean).join("/");
}

export function isValidDocumentSlug(value: string, policy: "segment" | "path" = "path"): boolean {
  const normalized = normalizeDocumentSlug(value);
  if (!normalized || normalized !== value) return false;
  const segments = normalized.split("/");
  if (policy === "segment" && segments.length !== 1) return false;
  return segments.every((segment) => segment === segment.trim() && ![".", "..", "__empty_static_params__"].includes(segment) && !/[\\<>:"|?*#%\u0000-\u001f\u007f]/u.test(segment));
}

export function documentRefKey(ref: DocumentRef): string {
  return `${ref.kind}:${ref.id}`;
}

export function isValidDocumentId(value: string): boolean {
  return /^doc_[a-z0-9_-]+$/u.test(value);
}

export function documentAddressKey(address: DocumentAddress): string {
  return `${address.kind}:${normalizeDocumentSlug(address.slug)}`;
}

export function isDocumentKind(value: unknown): value is DocumentKindId {
  return typeof value === "string" && (DOCUMENT_KIND_IDS as readonly string[]).includes(value);
}

export function isPublishableDocumentKind(value: unknown): value is PublishableDocumentKind {
  return isDocumentKind(value) && value !== "markdown";
}

export function stableDocumentId(kind: DocumentKindId, legacySlug: string): string {
  const input = `${kind}\0${normalizeDocumentSlug(legacySlug)}`;
  return `doc_${bytesToHex(sha256(utf8ToBytes(input)))}`;
}
