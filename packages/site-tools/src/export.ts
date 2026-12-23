import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { sitePathHref, siteViewRenderers } from "@jas/content-core";
import { validateWorkspace } from "./workspace";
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

function removeRoute(out: string, address: string) {
  const route = path.join(out, address.slice(1));
  for (const suffix of [".html", ".txt"]) fs.rmSync(route + suffix, { force: true });
  if (fs.existsSync(route) && fs.statSync(route).isDirectory()) {
    for (const name of fs.readdirSync(route)) if (name.startsWith("__next.") && name.endsWith(".txt")) fs.rmSync(path.join(route, name), { force: true });
  }
}

export function finalizeExport(root = process.cwd()): void {
  const { canonical, redirects } = validateWorkspace(root);
  const out = workspaceFile(root, "out");
  for (const definition of Object.values(siteViewRenderers)) {
    if ("path" in definition && definition.path !== "/" && !canonical.has(definition.path)) removeRoute(out, definition.path);
  }
  const placeholders = new Set<string>();
  for (const file of files(out)) {
    const parts = path.relative(out, file).split(path.sep);
    const index = parts.findIndex((part) => /^__empty_static_params__(?:\.(?:html|txt))?$/.test(part));
    if (index >= 0) placeholders.add(path.join(out, ...parts.slice(0, index + 1)));
  }
  for (const placeholder of placeholders) fs.rmSync(placeholder, { recursive: true, force: true });
  const basePath = process.env.REPO_NAME && process.env.CUSTOM_DOMAIN !== "true" ? `/${encodeURIComponent(process.env.REPO_NAME)}` : "";
  const aliases = [];
  for (const [previous, current] of redirects) {
    const from = basePath + sitePathHref(previous);
    const to = basePath + sitePathHref(current);
    const target = workspaceFile(root, `out${previous}.html`, true);
    if (fs.existsSync(target)) throw new Error(`旧地址与已有静态页面冲突：${from}`);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, `<!doctype html><html lang="zh-CN" data-pagefind-ignore="all"><head><meta charset="utf-8"><meta name="robots" content="noindex"><link rel="canonical" href="${to}"><meta http-equiv="refresh" content="0;url=${to}"><title>页面已移动</title></head><body><a href="${to}">前往新地址</a></body></html>\n`);
    aliases.push({ from, to });
  }
  if (aliases.length) fs.writeFileSync(path.join(out, "route-aliases.json"), JSON.stringify(aliases, null, 2) + "\n");
  const assets = new Set<string>();
  for (const file of files(out).filter((file) => file.endsWith(".html"))) {
    const html = fs.readFileSync(file, "utf8");
    for (const match of html.matchAll(/\/(?:media|photography)\/[^\s"'<>\\,]+/g)) assets.add(decodeURIComponent(match[0]));
  }
  for (const directory of ["media", "photography"]) {
    const copied = new Set(files(path.join(root, "public", directory)).map((file) => path.relative(path.join(root, "public", directory), file).split(path.sep).join("/")));
    for (const file of files(path.join(out, directory))) {
      const relative = path.relative(path.join(out, directory), file).split(path.sep).join("/");
      if (copied.has(relative) && !assets.has(`/${directory}/${relative}`)) fs.unlinkSync(file);
    }
  }
  const sourceSha = process.env.GITHUB_SHA ?? execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  if (!/^[0-9a-f]{40,64}$/.test(sourceSha)) throw new Error("部署版本标记无效。");
  fs.writeFileSync(path.join(out, "deployment.json"), JSON.stringify({ sourceSha }) + "\n");
}
