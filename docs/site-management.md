# 站点内容合同和工具

`content-core` 0.9.0 持有统一的 `jas.document` v2 合同。每份文档拥有稳定 `id`、语义 `kind`、公共 `slug`、存储路径、公共属性及类型扩展字段。解析入口 `parseDocumentEnvelope` 和 `getDocumentKindDefinition` 供工作区、编辑器及博客统一使用。导航使用 `document:<id>`，相关文章及栏目手动条目通过 `{ id, kind }` 查找文档。目录移动保留 ID 和 slug，显式改 slug 时通过 `routeAliases` 保留旧地址。包导出 `@jas/content-core/schema.json` 供外部工具校验 frontmatter。

`content-ui` 0.7.0 提供共享列表、正文、摄影及随内容容器布局的目录。`PublicationTime` 在各类内容中展示首次发布时间，`./back-to-top` 提供独立返回顶部入口。`./lists` 导出 `NoteCategoryNavigation`，宿主可组合分类、卡片和筛选控件，继续复用多级分类的同一实现。列表页、栏目标题与空状态分别提供 `content-list-page`、`content-section-heading`、`content-empty` 样式入口。代码块、宽表格和 Mermaid 图表支持键盘聚焦与横向滚动，并保留可见焦点。图表按生成尺寸显示，窄屏不缩小标签；表格列保留最小宽度。返回顶部按钮位于内容末尾，避免遮住正文，编辑器预览仍使用自身的滚动容器。宿主先导入 `@jas/content-ui/theme.css`，再导入应用样式和 `@jas/content-ui/styles.css`。颜色仅在主题入口定义，内容容器不再重置颜色。`ContentHost.theme` 可明确指定浅深主题，未指定时继承父级与宿主；`useRootTheme` 提供根主题订阅。`graph-ui` 0.3.0 复用相同变量，默认节点随主题变化，明确指定的节点颜色保持原意。

`site-tools` 0.9.0 是 Node 专用包，持有统一工作区扫描、校验、图片处理、版本化清单写入、迁移、静态产物整理及 GitHub Pages 发布流程。博客通过 `workspaceDocuments` 获取共享 envelope，发布前记录首次时间并核对引用和地址冲突。静态输出为可公开文档生成旧地址重定向，防止搜索重复索引。应用通过固定安装包消费公共合同。

旧首页结构仅由 `@jas/content-core/site/migration` 的显式迁移器接收。工具 `migrate` 先读取原始配置再转换，备份原始字节与编辑器恢复记录。匹配迁移前磁盘版本的草稿更新基准版本，已有冲突继续保留；重复迁移不重复改写。升级时先关闭编辑器，再执行博客的 `npm run site:migrate`，备份目录不能与其他工作区混用。

工具 CLI 的协议版本为 3，工作区结果包含统一 `content` 文档摘要及其稳定引用。标准输入接收单个 JSON 对象，标准输出使用逐行 JSON 消息 `progress`、`result` 和 `error`。桌面端拒绝旧协议并提示更新依赖。迁移日志记录源文件与迁移结果的 SHA-256，恢复时再次核对摘要。

文件写入使用工作区锁、临时文件与原子替换。导入请求持有输入和每张产物的摘要，支持逐项恢复。删除素材先验证引用及文件摘要，再写清单并按日志完成清理。发布记录绑定源提交、构建文件摘要和部署工作流；恢复不会盲目重放提交。

公开包的测试仅使用人工构造的内容和临时 Git 仓库，不包含用户创作数据或凭据。

文本字段只接受字符串；空文本写作 `""` 或省略。所有文档统一使用 `title` 和 `summary`，`tags/companions` 使用字符串数组，`techStack` 使用包含 `name` 的对象数组，日期为真实的 `YYYY-MM-DD`，日志时间为 `HH:MM`。非法字段保留原文并报告问题，其他合法字段和发布状态不受影响。修改其他属性不会将尚未修复的非法字段覆盖为空值。

应用读取使用 `parseDocumentEnvelope`，保存使用 `serializeDocumentEnvelope`。标题和日志文件名推断只用于展示投影，缺少日志时间保持为空。旧字段和旧地址引用由显式迁移器转换。
