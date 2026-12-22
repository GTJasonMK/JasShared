import type { FrontmatterHelpExample } from "./frontmatterHelpSchema";

const NOTE_RAW = `---
document: jas.document
schemaVersion: 2
kind: note
id: doc_example_note
slug: example-note
publication: draft
title: React 状态同步排查笔记
date: 2026-04-03
summary: 先写结论，再拆原因与修复步骤，是最常见也最容易复用的笔记写法。
tags: [react, 调试, 前端]
---

## 问题背景

最近在开发编辑器时，预览状态与工具栏状态出现了不同步的问题，症状是切换视图后按钮高亮没有立即更新。

## 核心结论

1. 先确认状态源头，避免多个组件各自维护同名状态。
2. 把派生状态留在渲染层，不要重复写入 store。
3. 修复后补一条回归测试，防止下一次重构回退。

## 排查过程

### 1. 复现条件

- 在主编辑区切换预览模式
- 再打开帮助面板
- 返回后观察工具栏按钮状态

### 2. 根因定位

> [!TIP]
> 笔记最常见的写法是“背景 -> 结论 -> 过程 -> 总结”，读者能最快抓到重点。

经过比对发现，真正的视图状态保存在 store 中，但工具栏还维护了一份局部状态，导致两边更新时机不一致。

## 总结

这类笔记适合把结论放前面，把细节作为支撑材料写在后面，方便自己复盘，也方便后续整理成文章。`;

export const FRONTMATTER_NOTE_HELP_EXAMPLE: FrontmatterHelpExample = {
  id: "frontmatter-note",
  navTitle: "note 写法",
  title: "note（学习笔记）",
  type: "note",
  description:
    "适合沉淀调研、教程、问题排查与知识总结。最常见结构是背景 -> 结论 -> 过程 -> 总结。",
  suitableFor:
    "当你希望读者先快速理解主题，再决定是否深入细节时，note 是最稳妥的写法。它尤其适合记录问题排查、知识整理、教程总结。",
  commonPatterns: [
    "在编辑器的站点设置中管理文档分类，为笔记选择所属分类；分类可以继续嵌套，博客按层显示分类入口。",
    "先用 `summary` 概括主题，方便列表页快速判断是否值得点开。",
    "正文优先写 `问题背景` 或 `适用场景`，让读者知道这篇笔记解决什么问题。",
    "把最重要的结论提前成独立章节，例如 `核心结论`、`结论先行` 或 `关键结论`。",
  ],
  writingTips: [
    "分类用于组织学习文档；父分类会包含下级分类的笔记，分类改名或调整上级不会改变文章地址。",
    "标签只保留 2-4 个最稳定的关键词，不要把正文小节标题也都写成标签。",
    "如果内容明显是步骤教学，正文可以改成“前置条件 -> 步骤 -> 常见问题”的教程结构。",
    "排查类笔记建议保留失败尝试与最终根因，后续复盘价值比只写结论更高。",
  ],
  raw: NOTE_RAW,
  scenarioExamples: [
    {
      id: "note-conclusion-first",
      title: "结论先行的排查笔记",
      description:
        "这是最常见的 note 写法，适合问题排查、踩坑记录和调试总结。",
      code: `---
publication: draft
title: React 渲染不同步排查
summary: 先给结论，再补复现条件和根因。
---

## 核心结论

- 问题源头是重复状态
- 修复方式是收敛到单一 store

## 排查过程

1. 先复现
2. 再定位
3. 最后补测试`,
      notes: [
        "读者通常先想知道答案，所以结论放前面是最稳的默认选择。",
        "如果后文很长，建议把修复建议也一起放进 `核心结论`，避免用户必须通读全文。",
      ],
    },
    {
      id: "note-step-by-step",
      title: "步骤型学习笔记",
      description:
        "当 note 更像教程或实践记录时，可以把正文改成步骤结构，而不是排查结构。",
      code: `---
publication: draft
title: Tauri 开发环境准备
tags: [tauri, 环境配置]
---

## 前置条件

- 已安装 Rust
- 已安装 Node.js

## 操作步骤

1. 运行 \`npm install\`
2. 运行 \`npm run dev:app\`
3. 打开编辑器确认窗口正常启动

## 常见问题

- 如果窗口打不开，先检查 Tauri 依赖是否安装完整`,
      notes: [
        "这种结构适合教程、配置说明和知识整理，不必强行写成“问题背景”。",
        "步骤型 note 仍然是 note，本质区别在于正文组织方式，而不是 frontmatter 字段多少。",
      ],
    },
    {
      id: "note-vs-doc",
      title: "什么时候该改写成 doc",
      description:
        "如果内容更像长期维护的操作说明，而不是知识总结或排查结论，就应该从 note 改成 doc。",
      code: `---
publication: draft
title: 本地发布检查流程
date: 2026-04-03
---

## 适用范围

适用于每次准备提交到 GitHub Pages 之前的统一检查。

## 操作步骤

1. 运行 \`npm test\`
2. 运行 \`npm run build\`
3. 确认帮助页示例与预览一致`,
      notes: [
        "如果正文主要是固定流程、检查单和团队协作说明，doc 比 note 更贴切。",
        "note 更强调结论、背景和推理过程；doc 更强调步骤、范围和执行说明。",
      ],
    },
  ],
};
