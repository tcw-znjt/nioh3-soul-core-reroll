# AGENTS.md — 仁王3刷魂核词条助手（Nioh 3 Soul Core Reroll）

> 本文件是工作区**交接/记忆文档 + 功能地图**：新会话提到某功能的改进或 bug 修复时，先在此按功能定位模块，再看对应代码。只索引项目本身功能，保持准确、简洁。

## 全局要求：任务完成后更新交接文档

- 每次任务完成后，**必须在当前工作区更新本 `AGENTS.md`**：更新「当前状态」「最近更新」，有功能增减时同步改「功能地图」。
- 原地更新，不无限追加；信息准确完整、尽量简洁。缺失时新建。

## 当前状态（2026-12-30）

- 版本 **v0.5.3**（`0.5.3`），分支 `main`，标签 `v0.5.3`，已推送并发布 GitHub Release。
- 最近提交：Release v0.5.3 —— 修复 Veyra 循环第 2 次截图报 `读取目标画面失败：Access to the path is denied.`：v0.5.2 的 OCR 帧缓存 `Bitmap.Clone` 仍持有上一帧 `latest.png` 的文件句柄，导致下一帧替换失败。`OcrCommands.cs` `GetSourceBitmap` 改为 `LoadIndependentBitmap`（`File.ReadAllBytes` + 内存流解码 + `LockBits` 复制到独立位图），缓存键增加创建时间；`Commands.cs` `SavePng` 对目标文件短暂占用重试 10 次并抛出带路径的 `capture_write_failed`；已重建 `bin/win-x64-v2/`。
- 验证：`capture → OCR → capture` 连续 3 次截图通过，OCR 可读到重拍后的新画面；真实插件 `test_detection`（不按键）通过；`npm run check` 通过；`npm test` 28 项通过。
- 待办：暂无。

## 功能地图（按功能找模块）

> 行号为当前版本近似值，以符号名/函数名为准；核心逻辑集中在 `nioh3-soul-core-reroll/lib/service.js`（下称 `service.js`）。

| 功能点 | 实现位置（符号/行） | 相关测试 / 备注 |
|---|---|---|
| 默认设置（窗口/检测/timing） | `service.js:19` `DEFAULT_SETTINGS`（timing 在 `:36`） | `service.test.mjs` 末条默认值断言 |
| 设置校验/合并/持久化 | `service.js:749` `validateAndMergeSettings`（timing 范围 `:798-806`、window 16:9 `:807`）；加载合并 `:384` `mergeLoadedSettings`；读写 `#saveSettings` `:482` | `peasyo.test.mjs` 窗口尺寸/wholeList 测试 |
| 面板 UI（选择窗口、目标词条、高级设置、运行状态、日志、自动保存） | `client.js`：中文文案 `:14` 起、英文 `:146` 起；页面组件 `AutopilotPage` `:384`；自动保存 `persistDraft` `:413`；卡片：步骤1 `:787`、步骤2 `:823`、高级设置 `:876`、运行区 `:941` 起；样式 `:1045` 起 | 改文案/默认显示直接搜对应 key（如 `settleMs`） |
| 窗口枚举与目标选择 | `service.js:581` `listWindows`、`:710` `selectTarget`；helper `Commands.cs` `ListWindows` `:125` | `peasyo.test.mjs` |
| 软件识别（Veyra/PeaSyo/其他） | `lib/software.js:96` `detectSoftware`（正则/进程名常量 `:8-9`）；布局选择 `:108` `layoutForTarget` | `peasyo.test.mjs` 首条 |
| 窗口强制 16:9 客户区 | `service.js:902` `#ensureWindow16x9`；尺寸归一化 `:354` `normalizeWindowSize`；helper `Commands.cs:534` `EnsureAspect`（DPI/最大化/工作区处理） | 改窗口行为先看 helper |
| 按键方式选择与准备（启动前） | `service.js:862` `#effectiveInputMode`、`:1202` `#prepareInput`、`:872` `#validateInputForStart` | 模式：`veyra-key` / `peasyo-key` / `peasyo-ws` / `key` |
| Veyra 键鼠接管/就绪/F1 释放 | `service.js:598` `getVeyraReadiness`；接管+OCR 校验+重新接管 `:1293-1332`；结束释放 `:1506` `#releaseVeyra`；常量 `VEYRA_UNLOCK_VK` `:10`、`ARM_CHECK_ROI` `:14` | 失焦即停；`autoArm` 可关 |
| PeaSyo 前台键盘映射 | `software.js:112` 默认配置路径、`:120` `loadPeasyoConfig`、`:183` `resolvePeasyoMapping`、`:164` `peasyoKeyToVk`；`service.js:636` `getPeasyoReadiness`、准备 `:1250-1277`（聚焦后等 450ms） | `peasyo.test.mjs` 映射/就绪测试 |
| PeaSyo 后台 WebSocket 模式（默认开） | `service.js:657` `#peasyoSessionInfo`、`:683` `getPeasyoState`、准备/探测 `:1209-1237`（`peasyoProbe`）、循环发送 `:1401-1402`（`peasyoPress` button=cross）；helper `PeasyoWs.cs`：`Info` `:120`、`Probe` `:136`、`Press` `:177`、端口发现 `DiscoverCandidates` `:49` | 不抢焦点、可遮挡、不可最小化；`peasyo.test.mjs` 后台模式 4 条 |
| 循环主流程（按 ×→等待→截图→检测→判定→间隔） | `service.js:1390` `#runLoop`；`start` `:1339`；`stop` `:1587`；结束归档 `:1517` `#finishRun`、错误分类 `:1492` `#finishWithError` | `service.test.mjs` 状态机/循环测试 |
| 默认时间参数与计时 | `service.js:36`（`settleMs=200`、`intervalMs=20`、`pressHoldMs=80`、`maxAttempts=0`、`timeoutMinutes=120`）；循环使用 `:1418`（settle）、`:1487-1488`（interval）；上限判断 `:1397-1398,1481-1486` | 改默认值同步 `service.test.mjs` 与两份 README；面板输入范围在 `client.js:912-919` |
| 截图/预览/裁剪 | `service.js:927` `#captureInto`、`:941` `capturePreview`；helper `Commands.cs:265` `Capture`（PrintWindow 客户区）、`ClientCropRect` `:335`、`Crop` `:381`、`SavePng` `:352`（原子替换 + 短暂占用重试） | 截图黑屏判断 `IsEffectivelyBlack` `:366`；`latest.png` 由循环每帧替换，写入失败抛 `capture_write_failed` |
| OCR 检测（逐行/整列/补识别） | `service.js:1073` `#detect`：整列 `:1083-1092`、逐行 `:1093-1118`、缺失效果补识别 `:1025` `#recoverMissingEffects` + `#pickRecoveredEffect` `:1000`；helper `OcrCommands.cs:18` `Recognize`（ROI/scale/grayscale/contrast；帧缓存 `GetSourceBitmap` 经 `LoadIndependentBitmap` 复制为独立位图、不持文件句柄；快速 ROI 拷贝 `CopyWithPadding`/`BuildCanvas`、引擎缓存 `EngineCache`） | 行解析 `buildCandidateRows` `:133`、`buildWholeListCandidateRows` `:201`、`parseCandidateRowBoxes` `:275`、`parseCandidateBand` `:233`；整列仅在所有目标无效果时生效；改 `OcrCommands.cs` 后需 `dotnet publish` 重建 helper |
| 匹配规则（部分/严格/效果归一化/保底） | `service.js:295` `matchCandidateRows`；归一化 `compact` `:63`、`normalizeEffectText` `:73`、`effectKind` `:89`；保底/类型不符判定 `:1123-1138` 与循环停止 `:1460-1478` | `service.test.mjs` 匹配/保底 7 条；改匹配语义先看这些 |
| 检测布局坐标（Veyra/PeaSyo 分开） | `software.js:52-66` 五行 y 带（`CANDIDATE_ROW_LAYOUT_VEYRA/PEASYO`）、`:71-94` `CANDIDATE_LAYOUTS`（x0/x1/nameX1/effectX0/effectX） | 归一化到完整 16:9 帧，不随分辨率变化；本地标定工具 `tools/layout-calibrator/`（不入库） |
| 图片模板匹配（可选检测模式 image） | `service.js:951` `setTargetFromPreview`、`:989` `clearTemplate`、`#validateDetection` 图片分支 `:841-850`、`#detect` 图片分支 `:1145-1160`；helper `TemplateMatcher.cs:22` `Match`（NCC+降采样） | `threshold` 默认 0.86；`#templateArgs` `:886` |
| 日志/运行记录/桌面通知/提示音 | `service.js:517` `#appendLog`、`:1579` `#pruneRuns`、通知调用 `:1517-1577`；helper `Commands.cs:739` `Notify`、`Notifications.cs:11` `ShowAndWait`、`Program.cs:90` `SpawnNotify` | 日志显示 `client.js:1017` |
| 本地 HTTP API 与 Agent 工具 | `index.js:144` `apply`（路由 `:162-196`，CSRF 头 `:13/183`）；工具定义 `:79` `createTool`（名 `nioh3_soul_core_reroll`）；状态裁剪 `:65`；数据目录/迁移 `:9-19` | 面板用 `API_BASE`（`client.js:10`） |
| 版本号单一来源与同步 | 源 `nioh3-soul-core-reroll/package.json`；`scripts/sync-version.mjs`（同步根 `package.json` 与 `client.js` `VERSION`）；测试 `tests/version-sync.test.mjs` | 改版后 `npm run version:sync` |
| 数据目录 | `index.js:11-19` `resolveDataDir`：`%LOCALAPPDATA%\dsh-nioh3-soul-core-reroll`，首次从旧 `dsh-ps5-autopilot` 迁移；`service.js:444` `this.paths` | 设置/模板/runs/previews 位置 |

## 常见改动定位

- **改默认时间/等待逻辑** → `service.js:36` + `#runLoop`；同步 `tests/service.test.mjs`、`nioh3-soul-core-reroll/README.md`、根 `README.md`。
- **调 OCR 坐标/行带** → `lib/software.js` `CANDIDATE_LAYOUTS`（改完用 `tools/layout-calibrator` 标定，参考 `reference/`）。
- **改匹配/保底规则** → `service.js` `matchCandidateRows` / `normalizeEffectText`；`service.test.mjs` 覆盖。
- **新增/修改按键方式** → `lib/software.js`（映射）+ `service.js`（`#effectiveInputMode`、`#prepareInput`、`#runLoop` 发送）+ `helper/Ps5LoopHelper/Commands.cs` 或 `PeasyoWs.cs`。
- **改面板文案/字段/布局** → `client.js` 的 `zh`/`en` 字典与 `AutopilotPage`；注意 `client.js` 版本号由脚本同步。
- **改 helper 命令** → `helper/Ps5LoopHelper/Commands.cs` `Execute` 分发 + 对应类；改完按根 README 命令 `dotnet publish` 重建 `nioh3-soul-core-reroll/bin/win-x64-v2/`（随包提交）。
- **发版** → 改 `nioh3-soul-core-reroll/package.json` 版本 → `npm run version:sync` → `npm run check` + `npm test` → commit → annotated tag `vX.Y.Z` → push 分支与标签 → GitHub Release。

## 常用命令

```powershell
npm run check        # 语法检查 + 版本一致性
npm test             # 28 项测试（service / peasyo / version-sync）
npm run version:sync # 同步根 package.json 与 client.js VERSION
```

## 约定/注意

- 根 `package.json`、`cordis.patch.yml` 仅 Git 安装入口；源码在 `nioh3-soul-core-reroll/`。
- 不入库：`.scratch/`、`reference/`、`tools/`、helper 的 `bin/`/`obj/`；运行时 `nioh3-soul-core-reroll/bin/win-x64-v2/` 随包提交。
- 测试用 mock helper（`service.test.mjs:77` `runMockLoop`），跑的是真实 `AutopilotService` 状态机。
- OCR 帧缓存只能用独立位图（`LoadIndependentBitmap`）：`new Bitmap(path)` 或 `Bitmap.Clone` 来源位图会持续锁住 `latest.png`，使下一帧截图替换报 `Access to the path is denied.`。
- DSH 桌面 profile 曾同时启用旧测试包 `@local/nioh3-soul-core-reroll-test`（`0.5.0-beta.1`，`.scratch/test-bundle/`）和正式插件，导致面板 HTTP 路由可能落到旧实例；2026-12-30 已从 profile 移除测试包，只保留指向工作区的 `@local/nioh3-soul-core-reroll`，不要再安装测试包。
- `settleMs` 最小 200；当前默认 200，OCR 读到过场画面时建议用户在高级设置调大等待。

## 最近更新

- 2026-12-30：发布 v0.5.3（修复 OCR 帧缓存锁住 `latest.png` 导致循环第 2 次截图 `Access to the path is denied.`；`LoadIndependentBitmap` 独立像素副本 + 截图写入重试/带路径报错）。
- 2026-12-29：发布 v0.5.2（helper OCR 效率优化：帧缓存/快速 ROI 拷贝/引擎缓存，逐行 OCR 约 700–1000ms → 150–160ms，输出与原版 84 次逐调用对比 0 差异）。
- 2026-12-29：重构 `AGENTS.md` 为功能地图（按功能→模块/符号/测试定位），保留全局交接要求与 v0.5.1 状态。
- 2026-12-28：发布 v0.5.1（默认 `settleMs 200 / intervalMs 20`）。
