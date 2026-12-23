import { defaultSiteTemplateManifest, siteViewRenderer, type SiteConfig } from "../packages/content-core/src/index";

export function fixtureSite(): SiteConfig {
  return {
    siteSchemaVersion: 2, name: "Synthetic site", description: "Synthetic description", footer: "Synthetic author",
    home: { motto: "Synthetic", description: "" }, noteCategories: [],
    views: defaultSiteTemplateManifest().templates.flatMap((template) => {
      const path = siteViewRenderer(template.renderer).path;
      return path ? [{ id: template.id, path, title: template.label, templateId: template.id, description: "", enabled: true }] : [];
    }),
    navigation: [{ target: { type: "view", id: "home" }, label: "Home", visible: true }, { target: { type: "view", id: "notes" }, label: "Notes", visible: true }],
    comments: { enabled: false, repo: "", repoId: "", category: "", categoryId: "" },
  };
}

export function legacySite() {
  const { siteSchemaVersion: _version, views, navigation: _navigation, ...site } = fixtureSite();
  return {
    ...site, sections: Object.fromEntries(views.map(({ id, title, description, enabled }) => [id, { title, description, enabled }])),
    navigation: [{ target: "home", label: "Home", visible: true }, { target: "notes", label: "Notes", visible: true }],
  };
}
