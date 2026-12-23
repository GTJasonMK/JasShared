import fs from "node:fs";
import path from "node:path";
import { assertDocumentIdentities, assertSiteViews, contentSummary, parseFriends, type SiteConfig } from "@jas/content-core";
import { migrateSiteConfig, migrateTemplateManifest } from "@jas/content-core/site/migration";
import { withWorkspaceLock, workspaceFile } from "./files";
import { applyMigrationFiles, migrationDigest, type MigrationFile } from "./migration-journal";
import { readFriendsSnapshot, readPhotos, SITE_FILE, TEMPLATE_MANIFEST_FILE, workspaceDocuments, workspaceRoutePlan } from "./workspace";
import { publicationState } from "./publish";

const journal = "site-views-migration.json";
const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
const read = (file: string) => fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
interface MigrationOptions { editorStateDirectory?: string; check?: boolean }

export async function migrateWorkspace(root: string, backupDirectory: string, options: MigrationOptions = {}) {
  const canonicalRoot = fs.realpathSync(root);
  const inspect = () => {
    const sourceFiles = workspaceDocuments(root);
    assertDocumentIdentities(sourceFiles.map(({ envelope }) => envelope));
    for (const { relative, envelope } of sourceFiles) {
      if (envelope.issues.some(({ level }) => level === "blocking")) throw new Error(`${relative} 需要先完成元文档迁移。`);
    }
    const documents = sourceFiles.map(({ envelope }) => contentSummary(envelope));
    const plans: MigrationFile[] = [];
    const resuming = fs.existsSync(path.join(backupDirectory, journal));
    const planned = (name: string, destination: string, convert: (raw: string | null) => string) => {
      const current = read(destination);
      const original = resuming ? read(path.join(backupDirectory, name)) ?? current : current;
      const next = convert(original);
      plans.push({ relative: name, destination, before: current === null ? null : migrationDigest(current), next });
      return { original, next };
    };

    let site!: SiteConfig;
    const siteDestination = workspaceFile(root, SITE_FILE);
    const siteFile = planned(SITE_FILE, siteDestination, (raw) => {
      if (raw === null) throw new Error("找不到站点配置。");
      const value: unknown = JSON.parse(raw);
      site = migrateSiteConfig(value, { documents });
      return "siteSchemaVersion" in (value as SiteConfig) && JSON.stringify(site) === JSON.stringify(value) ? raw : json(site);
    });
    let manifest!: ReturnType<typeof migrateTemplateManifest>;
    planned(TEMPLATE_MANIFEST_FILE, workspaceFile(root, TEMPLATE_MANIFEST_FILE, true), (raw) => {
      const value: unknown = raw === null ? undefined : JSON.parse(raw);
      manifest = migrateTemplateManifest(value);
      return raw !== null && JSON.stringify(manifest) === JSON.stringify(value) ? raw : json(manifest);
    });
    const { presentation, canonical } = workspaceRoutePlan(root, site, manifest, documents, readPhotos(root));

    if (options.editorStateDirectory) {
      const state = publicationState(root, options.editorStateDirectory);
      const needsMigration = plans.some((file) => file.before !== migrationDigest(file.next));
      if (needsMigration && state && !["idle", "complete"].includes(state.phase)) throw new Error(`上次发布处于 ${state.phase}，请先核对原提交与部署结果。`);
      const draftPath = path.join(options.editorStateDirectory, "editor-drafts.json");
      if (fs.existsSync(draftPath)) planned("editor-drafts.json", draftPath, (raw) => {
        if (raw === null) throw new Error("草稿文件在迁移期间消失。");
        const records: unknown = JSON.parse(raw);
        if (!records || typeof records !== "object" || Array.isArray(records)) throw new Error("编辑器恢复记录格式无效，原始文件已保留。");
        const previousVersion = migrationDigest(siteFile.original!);
        const friends = readFriendsSnapshot(root);
        for (const [key, value] of Object.entries(records)) {
          if (key !== `site:${canonicalRoot}` && !key.startsWith(`site-backup:${canonicalRoot}:`)) continue;
          if (!value || typeof value !== "object" || Array.isArray(value) || !("site" in value)) throw new Error("站点恢复草稿格式无效，原始文件已保留。");
          const row = value as Record<string, unknown>;
          const draftSite = migrateSiteConfig(row.site, { draft: true, documents });
          const draftManifest = row.templateManifest == null ? manifest : migrateTemplateManifest(row.templateManifest);
          assertSiteViews(draftSite, draftManifest, documents);
          const sameBase = key === `site:${canonicalRoot}` && row.siteVersion === previousVersion;
          const draftFriends = row.friends === undefined ? friends.value : parseFriends(row.friends);
          const friendsVersion = row.friends === undefined ? friends.version : row.friendsVersion ?? "";
          if (typeof friendsVersion !== "string") throw new Error("站点恢复草稿的友链版本无效，原始文件已保留。");
          Object.assign(records, { [key]: { ...row, site: draftSite, friends: draftFriends, friendsVersion, templateManifest: draftManifest, ...(sameBase ? { siteVersion: migrationDigest(siteFile.next) } : {}) } });
        }
        return JSON.stringify(records) === JSON.stringify(JSON.parse(raw)) ? raw : json(records);
      });
    }
    const report = {
      files: plans.filter((file) => file.before !== migrationDigest(file.next)).map(({ relative }) => relative),
      routes: [...canonical].sort(),
      views: presentation.views.map(({ path }) => path),
      navigation: presentation.navigation.map(({ href, label }) => ({ href, label })),
      documents: documents.filter(({ ref }) => presentation.publicIds.has(ref.id)).map(({ ref, href, publishedAt }) => ({ id: ref.id, href, publishedAt })),
    };
    return { plans, report };
  };
  if (options.check) return inspect().report;
  return withWorkspaceLock(root, () => {
    const { plans, report } = inspect();
    const files = applyMigrationFiles(root, backupDirectory, plans, journal);
    return { ...report, files };
  });
}
