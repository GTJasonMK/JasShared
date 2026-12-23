import assert from "node:assert/strict";
import test from "node:test";
import { contentSummary, defaultSiteTemplateManifest, parseDocumentEnvelope, parseFriends, parseSiteConfig, parseTemplateManifest, planSiteRoutes, resolveSitePresentation, siteListItems, visibleFriends, type ContentSummary } from "../packages/content-core/src/index";
import { fixtureSite } from "./site-fixture";

function document(id: string, kind: ContentSummary["ref"]["kind"], slug: string, options: Partial<ContentSummary> = {}): ContentSummary {
  return { ref: { id, kind }, slug, title: slug, summary: "", path: `content/${kind}/${slug}.md`, href: `/${kind}s/${slug}`, publication: "published", ...options };
}

test("展示页手动条目先按置顶和顺序排列，规则条目去重后追加", () => {
  const rule = document("doc_rule", "note", "rule", { tags: ["基础"] });
  const other = document("doc_other", "note", "other", { tags: ["基础", "服务"] });
  const manual = document("doc_manual", "project", "manual", { tags: ["基础"] });
  const site = fixtureSite();
  site.views.push({ id: "learn", path: "/collections/learn", title: "学习", description: "", enabled: true, templateId: "documents", rule: { tags: ["基础"], tagMode: "any" }, manualItems: [{ ref: other.ref, pinned: false, order: 2 }, { ref: manual.ref, pinned: true, order: 9 }] });
  const view = resolveSitePresentation(site, defaultSiteTemplateManifest(), [rule, other, manual]).views.find(({ id }) => id === "learn");
  assert.deepEqual(view?.items.map((item) => item.slug), ["manual", "other", "rule"]);
});

test("文档卡片直接使用公开展示页的顺序和字段，包含置顶文章与封面", () => {
  const makeNote = (slug: string, date: string, publication: string) => contentSummary(parseDocumentEnvelope({
    kind: "note", slug, storagePath: `content/notes/${slug}.md`,
    raw: `---\ndocument: jas.document\nschemaVersion: 2\nkind: note\nid: doc_${slug}\nslug: ${slug}\ntitle: ${slug}\npublication: ${publication}\ndate: ${date}\ndisplay:\n  cover: { src: /media/cover.webp, alt: 封面, width: 2, height: 1 }\n---\n`,
  }));
  const pinned = makeNote("pinned", "2025-03-01", "published");
  const newer = makeNote("newer", "2026-03-01", "published");
  const draft = makeNote("draft", "2026-04-01", "draft");
  const site = fixtureSite();
  site.views.find(({ id }) => id === "notes")!.manualItems = [{ ref: pinned.ref, pinned: true, order: 0 }, { ref: draft.ref, pinned: true, order: 1 }];
  const { views } = resolveSitePresentation(site, defaultSiteTemplateManifest(), [newer, pinned, draft]);
  const items = siteListItems(views.find(({ id }) => id === "notes")!, "note");
  assert.deepEqual(items.map(({ title }) => title), ["pinned", "newer"]);
  assert.equal(items[0].display?.cover?.src, "/media/cover.webp");
});

test("同一种模板产生不同过滤页面，撤下最后一个入口才收回详情", () => {
  const site = fixtureSite();
  site.views.find(({ id }) => id === "notes")!.enabled = false;
  site.noteCategories = [{ id: "a", name: "A" }, { id: "b", name: "B", parentId: "a" }, { id: "c", name: "C" }];
  site.views.push(
    { id: "a", path: "/collections/专题甲", title: "甲", description: "", enabled: true, templateId: "notes", pageSize: 1, routeAliases: ["/collections/old-a"], rule: { categories: ["a"], includeDescendants: true } },
    { id: "c", path: "/collections/topic-c", title: "丙", description: "", enabled: true, templateId: "notes", rule: { categories: ["c"] } },
  );
  const a = document("doc_a", "note", "alpha", { category: "a" });
  const b = document("doc_b", "note", "beta", { category: "b" });
  const c = document("doc_c", "note", "gamma", { category: "c" });
  const draft = document("doc_private", "note", "private", { category: "a", publication: "draft" });
  const page = document("doc_about", "page", "about");
  const manifest = defaultSiteTemplateManifest();
  const documents = [a, b, c, draft, page];
  const resolved = resolveSitePresentation(site, manifest, documents);
  assert.deepEqual(resolved.views.find(({ id }) => id === "a")?.items.map(({ ref }) => ref.id), [a.ref.id, b.ref.id]);
  assert.deepEqual(resolved.views.find(({ id }) => id === "c")?.items.map(({ ref }) => ref.id), [c.ref.id]);
  assert.equal(resolved.publicIds.has(draft.ref.id), false);
  assert.equal(resolved.publicIds.has(page.ref.id), true);
  const routes = planSiteRoutes(site, resolved, documents, 0);
  assert.equal(routes.redirects.get("/collections/old-a/page/2"), "/collections/专题甲/page/2");
  site.views.find(({ id }) => id === "a")!.enabled = false;
  site.navigation.push({ target: { type: "document", ref: b.ref }, label: "保留", visible: true });
  const remaining = resolveSitePresentation(site, manifest, documents);
  assert.deepEqual([...remaining.publicIds].sort(), [b.ref.id, c.ref.id, page.ref.id].sort());
  assert.throws(() => parseSiteConfig({ ...site, views: [...site.views, { ...site.views.at(-1)!, id: "duplicate", path: "/collections/TOPIC-c" }] }), /地址冲突/);
});

test("友链校验重复标识并只公开已发布条目", () => {
  const friends = parseFriends([{ id: "a", name: "A", url: "https://a.example", description: "", order: 1, publication: "published" }, { id: "b", name: "B", url: "https://b.example", description: "", order: 0, publication: "draft" }]);
  assert.deepEqual(visibleFriends(friends).map((friend) => friend.id), ["a"]);
  assert.throws(() => parseFriends(friends.concat({ ...friends[0], id: "a" })), /重复/);
});

test("模板清单拒绝未声明的内容类型", () => {
  assert.throws(() => parseTemplateManifest({ version: 2, templates: [{ id: "bad", label: "坏模板", renderer: "documents", kinds: ["unknown"], capabilities: {} }] }), /文档类型无效/);
});

test("公开路径不能覆盖另一详情的静态文件名", () => {
  const site = fixtureSite();
  const documents = [document("doc_intro", "note", "intro"), document("doc_collision", "note", "intro.html")];
  assert.throws(() => planSiteRoutes(site, resolveSitePresentation(site, defaultSiteTemplateManifest(), documents), documents, 0), /公开地址冲突/);
});
