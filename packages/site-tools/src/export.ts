import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { documentHref, getDocumentKindDefinition, SECTION_IDS, visibleDocumentIds } from "@jas/content-core";
import { readSite, readTemplateManifest, validateWorkspace, workspaceDocuments } from "./workspace";
import { workspaceFile } from "./files";

export function prepareExport(root = process.cwd()): void {
  validateWorkspace(root);
  fs.rmSync(workspaceFile(root, "out", true), { recursive: true, force: true });
}

function files(directory: string): string[] {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((item) => {
    if (item.isSymbolicLink()) throw new Error("静态产物不接受符号链接。");
    const file = path.join(directory, item.name);
    return item.isDirectory() ? files(file) : [file];
  });
}

export function finalizeExport(root = process.cwd()): void {
  const site = readSite(root);
  const out = workspaceFile(root, "out");
  const published = workspaceDocuments(root).map(({ envelope }) => envelope).filter((document) => document.metadata.publication === "published");
  const visible = visibleDocumentIds(site, readTemplateManifest(root), published);
  const publicDocuments = published.filter((document) => visible.has(document.id));
  for (const id of SECTION_IDS) {
    if (site.sections[id]?.enabled) continue;
    for (const suffix of [".html", ".txt"]) fs.rmSync(path.join(out, id + suffix), { force: true });
    if (!publicDocuments.some((document) => getDocumentKindDefinition(document.kind).route.segment === id)) fs.rmSync(path.join(out, id), { recursive: true, force: true });
    else if (id === "notes") fs.rmSync(path.join(out, id, "page"), { recursive: true, force: true });
  }
  const basePath = process.env.REPO_NAME && process.env.CUSTOM_DOMAIN !== "true" ? `/${encodeURIComponent(process.env.REPO_NAME)}` : "";
  const redirects: { from: string; to: string }[] = [];
  for (const document of publicDocuments) {
    const route = getDocumentKindDefinition(document.kind).route;
    if (route.detailMode === "aggregate") continue;
    for (const alias of document.routeAliases ?? []) {
      const from = basePath + documentHref({ kind: document.kind, slug: alias });
      const to = basePath + documentHref(document);
      const relative = `out/${route.segment}/${alias}.html`;
      const target = workspaceFile(root, relative, true);
      if (fs.existsSync(target)) throw new Error(`旧地址与已有静态页面冲突：${from}`);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, `<!doctype html><html lang="zh-CN" data-pagefind-ignore="all"><head><meta charset="utf-8"><meta name="robots" content="noindex"><link rel="canonical" href="${to}"><meta http-equiv="refresh" content="0;url=${to}"><title>页面已移动</title></head><body><a href="${to}">前往新地址</a></body></html>\n`);
      redirects.push({ from, to });
    }
  }
  if (redirects.length) fs.writeFileSync(path.join(out, "route-aliases.json"), JSON.stringify(redirects, null, 2) + "\n");
  const assets = new Set<string>();
  for (const file of files(out).filter((file) => file.endsWith(".html"))) {
    const html = fs.readFileSync(file, "utf8");
    for (const match of html.matchAll(/\/(?:media|photography)\/[^\s"'<>\\,]+/g)) assets.add(decodeURIComponent(match[0]));
  }
  for (const directory of ["media", "photography"]) {
    // Public assets share output folders with generated page and route payloads.
    const copied = new Set(files(path.join(root, "public", directory)).map((file) => path.relative(path.join(root, "public"), file).split(path.sep).join("/")));
    for (const file of files(path.join(out, directory))) {
      const relative = path.relative(out, file).split(path.sep).join("/");
      if (copied.has(relative) && !assets.has("/" + relative)) fs.unlinkSync(file);
    }
  }
  const sourceSha = process.env.GITHUB_SHA ?? execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  if (!/^[0-9a-f]{40,64}$/.test(sourceSha)) throw new Error("部署版本标记无效。");
  fs.writeFileSync(path.join(out, "deployment.json"), JSON.stringify({ sourceSha }) + "\n");
}
