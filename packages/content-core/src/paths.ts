export function normalizeSlashes(filePath: string): string { return filePath.replace(/\\/g, "/"); }
export function pathIdentity(filePath: string): string {
  const normalized = normalizeSlashes(filePath);
  return /^(?:[a-z]:\/|\/\/)/i.test(normalized) ? normalized.toLowerCase() : normalized;
}
export function isSamePath(a: string, b: string): boolean { return pathIdentity(a) === pathIdentity(b); }

export function renameSiblingPath(oldPath: string, newBaseName: string, ext = ""): string {
  const name = newBaseName.trim();
  if (!name || name === "." || name === ".." || /[\\/]/.test(name)) throw new Error("名称不能为空，也不能包含路径分隔符或 .、.. 段。");
  const parent = oldPath.slice(0, Math.max(oldPath.lastIndexOf("/"), oldPath.lastIndexOf("\\")) + 1);
  if (!ext) return parent + name;
  const extension = ext.startsWith(".") ? ext : `.${ext}`;
  return parent + (name.toLowerCase().endsWith(extension.toLowerCase()) ? name : name + extension);
}
