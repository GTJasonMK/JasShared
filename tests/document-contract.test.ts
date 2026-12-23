import test from "node:test";
import assert from "node:assert/strict";
import {
  DOCUMENT_SCHEMA,
  DOCUMENT_SCHEMA_VERSION,
  assertDocumentIdentities,
  createDocumentSource,
  documentAddressKey,
  documentHref,
  documentRefKey,
  getDocumentKindDefinition,
  getPublishableDocumentKinds,
  isValidDocumentId,
  parseDocumentEnvelope,
  serializeDocumentEnvelope,
  stableDocumentId,
} from "@jas/content-core";

test("document registry describes every built-in kind and its route policy", () => {
  assert.equal(getDocumentKindDefinition("note").storage.directory, "notes");
  assert.deepEqual(getDocumentKindDefinition("project").fields.extension, ["github", "demo", "techStack"]);
  assert.equal(getDocumentKindDefinition("diary").route.detailMode, "aggregate");
  assert.equal(getDocumentKindDefinition("page").route.slugPolicy, "path");
  assert.equal(getDocumentKindDefinition("markdown").capabilities.publishable, false);
  assert.deepEqual(getPublishableDocumentKinds().map((definition) => definition.id), ["project", "note", "diary", "graph", "roadmap", "page"]);
});

test("document identities remain stable and separate from public addresses", () => {
  assert.equal(DOCUMENT_SCHEMA, "jas.document");
  assert.equal(DOCUMENT_SCHEMA_VERSION, 2);
  assert.equal(stableDocumentId("note", "database/intro"), stableDocumentId("note", "database\\intro"));
  assert.notEqual(stableDocumentId("note", "intro"), stableDocumentId("project", "intro"));
  assert.equal(documentRefKey({ id: "doc_1", kind: "note" }), "note:doc_1");
  assert.equal(documentAddressKey({ kind: "note", slug: "/database/intro/" }), "note:database/intro");
  assert.equal(documentHref({ kind: "note", slug: "database/intro" }), "/notes/database/intro");
  assert.equal(isValidDocumentId("doc_bb4a4824"), true);
  assert.equal(isValidDocumentId("legacy-id"), false);
});

test("envelope model uses kind-specific body projections", () => {
  const graph = parseDocumentEnvelope({ kind: "graph", raw: "---\ntitle: Graph\nsummary: Test\npublication: published\n---\n```graph\n{\"nodes\":[],\"edges\":[]}\n```\n", storagePath: "content/graphs/graph.md", slug: "graph" });
  const roadmap = parseDocumentEnvelope({ kind: "roadmap", raw: "---\ntitle: Plan\nsummary: Test\npublication: published\n---\n- [ ] First `high`\n", storagePath: "content/roadmaps/plan.md", slug: "plan" });
  assert.equal((graph.model as { graphData: { nodes: unknown[] } }).graphData.nodes.length, 0);
  assert.equal((roadmap.model as { items: unknown[] }).items.length, 1);
});

test("canonical identity survives storage moves and retains aliases when the address is edited", () => {
  const raw = createDocumentSource("---\ntitle: Example\ncustom: retained\n---\nBody", "note", "doc_example", "original/intro");
  const moved = parseDocumentEnvelope({ kind: "note", raw, storagePath: "content/notes/moved/other.md", slug: "moved/other" });
  assert.equal(moved.id, "doc_example"); assert.equal(moved.slug, "original/intro"); assert.deepEqual(moved.issues, []);
  const edited = serializeDocumentEnvelope({ ...moved, slug: "new/intro", routeAliases: [moved.slug] }, false);
  const saved = parseDocumentEnvelope({ kind: "note", raw: edited, storagePath: moved.storagePath, slug: "moved/other" });
  assert.equal(saved.slug, "new/intro"); assert.deepEqual(saved.routeAliases, ["original/intro"]); assert.equal(saved.source.extensions.custom, "retained");
  assert.throws(() => assertDocumentIdentities([saved, { ...saved, id: "doc_second", slug: "original/intro", routeAliases: [] }]), /地址冲突/);
  assert.throws(() => assertDocumentIdentities([{ ...saved, slug: "page/2" }]), /固定路由冲突/);
});
