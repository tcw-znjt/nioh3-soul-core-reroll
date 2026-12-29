# AGENTS.md — 仁王3刷魂核词条助手（Nioh 3 Soul Core Reroll）

> 本文件是**工作区交接/记忆文档**，供新会话快速接手；每次任务完成后由执行者在原文件更新（见下方「全局要求」）。

## 全局要求：任务完成后更新交接文档

- 每次执行任务完成后，**必须在当前工作区内更新本交接文档**（即本 `AGENTS.md`）。
- 保持**准确、完整、简洁**；原位更新当前状态，不无限追加历史；必要时在「最近更新」留 1~2 行摘要即可。
- 本文件缺失时新建。

## 当前状态（2026-12-29）

- 版本：**v0.5.1**（`0.5.1`），分支 `main`，标签 `v0.5.1`；已推送 origin，并已发布 GitHub Release。
- 最近提交：`5cf589e` — `Release v0.5.1: set default wait after X to 200 ms and post-miss interval to 20 ms`。
- 默认时间参数：`timing.settleMs = 200`（按 × 后等待 ms）、`timing.intervalMs = 20`（未命中后间隔 ms）；另外 `pressHoldMs = 80`、`maxAttempts = 0`（不限）、`timeoutMinutes = 120`。
- v0.5.1 变更：默认值由 1600/300 调整为 200/20；移除已不适用的“按 × 后等待低于 800 ms”面板警告；同步版本号与 README；新增默认值断言测试。
- 测试：`npm run check` 通过；`npm test` 28 项全部通过。

## 常用命令

```powershell
npm run check        # 语法检查 + scripts/sync-version.mjs --check（三处版本一致）
npm test             # 28 项测试（service / peasyo / version-sync）
npm run version:sync # 以 nioh3-soul-core-reroll/package.json 为准同步版本
```

## 关键结构与约定

- 插件源码在 `nioh3-soul-core-reroll/`；根 `package.json` 仅作 Git 安装入口。
- 版本号唯一来源：`nioh3-soul-core-reroll/package.json` 的 `version`；改后运行 `npm run version:sync`，同步根 `package.json` 与 `client.js` 的 `VERSION`。
- 关键文件：`nioh3-soul-core-reroll/lib/service.js`（默认设置、循环状态机）、`client.js`（面板 UI/文案）、`tests/*.test.mjs`、`scripts/sync-version.mjs`。
- 不纳入版本库：`.scratch/`、`reference/`、`tools/`、helper 的 `bin`/`obj` 中间目录；运行时 `nioh3-soul-core-reroll/bin/win-x64-v2/` 随包提交。
- 发布流程：改版本 → `npm run version:sync` → `npm run check` + `npm test` → `git commit` → annotated tag `vX.Y.Z` → `git push` 分支与标签 → GitHub Release。

## 待办 / 已知事项

- 暂无未完成事项。后续任务开始时先看本节与 git log。

## 最近更新

- 2026-12-29：建立本 `AGENTS.md` 作为工作区交接文档，记录全局要求与 v0.5.1 状态。
- 2026-12-28：发布 v0.5.1（默认 `settleMs 200 / intervalMs 20`）。
