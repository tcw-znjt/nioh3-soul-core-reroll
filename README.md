# 仁王3刷魂核词条助手（Nioh 3 Soul Core Reroll）

Version **v0.5.3** (`0.5.3`) · [GitHub repository](https://github.com/tcw-znjt/nioh3-soul-core-reroll)

配合 **Veyra 或 PeaSyo4Desk 的 PS5 串流**，在《仁王3》的“魂核变化”界面自动刷新候补列表，直到出现目标词条与效果。

> 两个串流软件共用同一套截图、OCR、匹配与循环逻辑；按键方案和检测坐标按软件自动选择：
> - **Veyra**：沿用“键盘鼠标模拟手柄”方案（自动点击接管、结束按 F1 释放，读取 Veyra 的键鼠映射）。
> - **PeaSyo4Desk**：默认使用**后台模式**——通过 PeaSyo 自己的本地 WebSocket（`ws://127.0.0.1:<随机会话端口>/stream`）发送 `×`（Cross），不切前台、不接管键鼠，窗口可以被其他窗口遮挡（**不要最小化**）。可在高级设置关闭“PeaSyo 后台模式”，回退到读取 PeaSyo 键盘映射、切前台发送按键的旧方式。
> - 启动循环或“试检当前画面”前，会**自动把目标窗口客户区调整为 16:9**（默认 `1920×1080`）；可在高级设置的“窗口尺寸”里手动覆盖，改宽或高会自动联动另一边。

> 给别人安装请看：[INSTALL.md](INSTALL.md)（下载、DSH 安装与 Veyra 设置步骤）。

## 功能

- 在 DSH 侧栏选择「仁王3刷魂核词条助手」。
- 选择正在显示游戏画面的 Veyra 窗口。
- 也可以选择 PeaSyo4Desk 的窗口（标题为 `PeaSyo`）。面板会显示 PeaSyo 是否就绪及 × 映射到的键盘按键。
- 每个目标分开填写“候补词条名称”和“效果”，效果可以留空。
- 插件循环发送 `×`，每次读取窗口，逐行独立识别候补列表 5 行；所有目标只填词条名称、未填效果时，可切换为一次识别整个候补列表。
- 命中目标后停止并提醒；支持部分匹配、严格匹配、效果留空，以及效果未识别或字母/数字类型不符时的保底停止提醒。
- **PeaSyo 后台模式**：不激活窗口、不抢占焦点，PeaSyo 可被其他窗口遮挡时继续运行；串流会话结束或连接失败会立即停止按键。Veyra 仍使用前台键鼠模拟（启动时切前台、自动接管，结束时按 `F1` 释放，切回 DSH 会安全停止）。

## 仓库结构

| 路径 | 说明 |
|---|---|
| `package.json`、`cordis.patch.yml` | 仓库根目录的 Git 安装入口：声明 DSH 组合包，并把导出指向下面的插件包。 |
| `nioh3-soul-core-reroll/` | 可安装的 DSH 插件包（本地目录安装用）：Host 服务、API、Agent 工具、Client 面板、多语言、运行时辅助程序与测试。 |
| `nioh3-soul-core-reroll/lib/service.js` | 循环状态机、固定归一化 5 行布局、逐行/整列 OCR、匹配规则与保底逻辑。 |
| `nioh3-soul-core-reroll/lib/software.js` | 软件识别、Veyra/PeaSyo 各自的按键方案与键位解析、各自的归一化检测布局（均按完整 16:9 画面标定）。 |
| `nioh3-soul-core-reroll/client.js` | DSH 中的 React 控制面板。 |
| `nioh3-soul-core-reroll/tests/service.test.mjs` | 匹配、保底与循环状态机测试。 |
| `nioh3-soul-core-reroll/tests/peasyo.test.mjs` | PeaSyo 映射、配置读取、布局、窗口尺寸与 PeaSyo 循环测试。 |
| `helper/Ps5LoopHelper/` | C# 辅助程序源码：截图、Windows OCR、按键/鼠标注入与提醒。 |
| `nioh3-soul-core-reroll/bin/win-x64-v2/` | 随插件发布的运行时辅助程序。 |

## 构建与测试

需要 Windows、.NET 9 SDK 与 Node.js 24。

```powershell
# 修改 helper 后重新构建
dotnet publish .\helper\Ps5LoopHelper\Ps5LoopHelper.csproj -c Release -r win-x64 --self-contained false -o .\nioh3-soul-core-reroll\bin\win-x64-v2

# 语法与逻辑测试
node --check .\nioh3-soul-core-reroll\index.js
node --check .\nioh3-soul-core-reroll\client.js
node --check .\nioh3-soul-core-reroll\lib\software.js
node --test .\nioh3-soul-core-reroll\tests\service.test.mjs .\nioh3-soul-core-reroll\tests\peasyo.test.mjs
```

## 安装

- **GitHub 直接安装（推荐）**：DSH → **插件** → **添加插件 → 安装第三方插件** → **Git 仓库**，粘贴 `https://github.com/tcw-znjt/nioh3-soul-core-reroll`。
- **本地目录安装**：选择本仓库根目录，或其中含 `package.json` 的子文件夹 `nioh3-soul-core-reroll/`，在 **插件** 页面安装/添加。

根目录的 `package.json` 与 `cordis.patch.yml` 只负责 Git 安装入口，源码全部在 `nioh3-soul-core-reroll/` 子目录；修改导出项或组合包声明时，请同步更新两处 `package.json`（根目录用 `./nioh3-soul-core-reroll/...` 前缀指向子目录）。**版本号**的唯一来源是 `nioh3-soul-core-reroll/package.json` 的 `version`：改完运行 `npm run version:sync`（`scripts/sync-version.mjs`）自动同步根 `package.json` 和 `client.js` 的 `VERSION`；`npm run check` / `npm test` 会校验三处一致，不一致就失败。完整使用说明、匹配语义、OCR 布局限制和 Veyra 键鼠模拟设置见 [nioh3-soul-core-reroll/README.md](nioh3-soul-core-reroll/README.md)。

## 版本与数据迁移

- 当前版本 `0.5.3`，Git 标签 `v0.5.3`；`v0.5.2`、`v0.5.1`、`v0.5.0`、`v0.4.1`、`v0.4`、`v0.3`、`v0.2`、`v0.1` 保留为历史快照。
- 设置目录从 `%LOCALAPPDATA%\dsh-ps5-autopilot\` 改为 `%LOCALAPPDATA%\dsh-nioh3-soul-core-reroll\`。首次加载时会将旧设置（以及模板）复制到新目录，旧目录保留作备份。
- 旧插件包 `@local/ps5-x-autopilot` 已由 `@local/nioh3-soul-core-reroll` 取代；Agent 工具名改为 `nioh3_soul_core_reroll`。

## Git

- 分支：`main`
- 当前发布标签：`v0.5.3`
- 辅助程序的 `bin`/`obj` 构建中间目录、调研参考 `reference/`、本地测试产物 `.scratch/` 和 DSH 检查工具 `tools/` 不纳入版本库；插件运行时 `bin/win-x64-v2/` 随包提交。
