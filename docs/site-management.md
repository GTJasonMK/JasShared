# 站点内容合同和工具

`content-core` 0.11.0 持有 `jas.document` v2 和站点展示合同。每份文档拥有稳定 ID 和独立的公共 slug。站点配置使用 `siteSchemaVersion: 2` 与 `views`。导航按视图 ID 或文档 `{ kind, id }` 引用。文档移动保留公共地址，显式改址时通过 `routeAliases` 保留旧地址。包导出 `@jas/content-core/schema.json` 供外部工具校验 frontmatter。

`content-ui` 0.11.0 提供共享列表、正文、摄影及随内容容器布局的目录。`PublicationTime` 在各类内容中展示首次发布时间，`./back-to-top` 提供独立返回顶部入口。`./lists` 导出 `NoteCategoryNavigation`，宿主可组合分类、卡片和筛选控件，继续复用多级分类的同一实现。列表页、栏目标题与空状态分别提供 `content-list-page`、`content-section-heading`、`content-empty` 样式入口。代码块、宽表格和 Mermaid 图表支持键盘聚焦与横向滚动，并保留可见焦点。图表按生成尺寸显示，窄屏不缩小标签；表格列保留最小宽度。返回顶部按钮位于内容末尾，避免遮住正文，编辑器预览仍使用自身的滚动容器。宿主先导入 `@jas/content-ui/theme.css`，再导入应用样式和 `@jas/content-ui/styles.css`。颜色仅在主题入口定义，内容容器不再重置颜色。`ContentHost.theme` 可明确指定浅深主题，未指定时继承父级与宿主；`useRootTheme` 提供根主题订阅。`graph-ui` 0.3.0 复用相同变量，默认节点随主题变化，明确指定的节点颜色保持原意。

`site-tools` 0.11.0 负责工作区校验、版本化站点保存、迁移和静态产物处理。博客、首次发布时间和静态导出共用 `resolveSitePresentation` 的公开范围。工作区保存和发布会核对模板、引用与公开地址冲突。静态输出生成已公开详情和展示页的旧地址重定向。

先关闭编辑器，在博客目录执行 `npm run site:migrate -- --check` 检查预期公开范围，再执行 `npm run site:migrate`。迁移更新站点配置、模板清单和相关站点草稿，备份原始字节。只有基准版本匹配的活动草稿才更新基准，原有冲突继续保留。Markdown 文档的旧格式迁移使用独立命令。

工具 CLI 协议版本为 5。桌面端在执行命令前核对协议。工作区结果包括站点、展示模板、摄影、友链和文档摘要。快速预览与静态站共用该摘要及展示页成员顺序。标准输入接收单个 JSON 对象，标准输出使用逐行 JSON 消息 `progress`、`result` 和 `error`。迁移恢复时再次核对输入和输出文件摘要。

文件写入使用工作区锁、临时文件与原子替换。导入请求持有输入和每张产物的摘要，支持逐项恢复。删除素材先验证引用及文件摘要，再写清单并按日志完成清理。发布记录绑定源提交、构建文件摘要和部署工作流；恢复不会盲目重放提交。

公开包的测试仅使用人工构造的内容和临时 Git 仓库，不包含用户创作数据或凭据。

文本字段只接受字符串；空文本写作 `""` 或省略。所有文档统一使用 `title` 和 `summary`，`tags/companions` 使用字符串数组，`techStack` 使用包含 `name` 的对象数组，日期为真实的 `YYYY-MM-DD`，日志时间为 `HH:MM`。非法字段保留原文并报告问题，其他合法字段和发布状态不受影响。修改其他属性不会将尚未修复的非法字段覆盖为空值。

应用读取使用 `parseDocumentEnvelope`，保存使用 `serializeDocumentEnvelope`。标题和日志文件名推断只用于展示投影，缺少日志时间保持为空。旧字段和旧地址引用由显式迁移器转换，应用运行时只处理 v2 合同。
