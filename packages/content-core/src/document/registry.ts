import { z } from "zod";
import { builtinDocumentKinds } from "../kinds/builtin";
import { documentIdentityFields } from "./field-schemas";
import type { DocumentKindDefinition, DocumentKindRoute, DocumentKindStorage } from "./registry-types";
import { DOCUMENT_KIND_IDS, type DocumentKindId, type PublishableDocumentKind } from "./types";

export function getDocumentKindDefinition(kind: DocumentKindId): DocumentKindDefinition {
  return builtinDocumentKinds[kind];
}

export function getDocumentKindDefinitions(): DocumentKindDefinition[] {
  return DOCUMENT_KIND_IDS.map((kind) => builtinDocumentKinds[kind]);
}

export function getPublishableDocumentKinds(): (DocumentKindDefinition & { id: PublishableDocumentKind })[] {
  return getDocumentKindDefinitions().filter((definition): definition is DocumentKindDefinition & { id: PublishableDocumentKind } => definition.capabilities.publishable);
}

export function documentKindStorage(kind: DocumentKindId): DocumentKindStorage {
  return getDocumentKindDefinition(kind).storage;
}

export function documentKindRoute(kind: DocumentKindId): DocumentKindRoute {
  return getDocumentKindDefinition(kind).route;
}

export function getDocumentJsonSchema(kind: DocumentKindId) {
  const definition = getDocumentKindDefinition(kind);
  return z.toJSONSchema(z.looseObject({ ...documentIdentityFields, kind: z.literal(kind), ...definition.fields.schemas }), { io: "input" });
}
