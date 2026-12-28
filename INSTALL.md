# 安装教程

## 你需要

- Windows 10/11 64 位
- DeepSeek Harness（DSH）
- [.NET 9 Desktop Runtime x64](https://dotnet.microsoft.com/download/dotnet/9.0)（辅助程序运行需要）
- **Veyra** 或 **PeaSyo4Desk**（任选其一），并已能通过它串流 PS5 上的《仁王3》
- Windows 中文 OCR 语言包（简体中文语言包通常已包含；识别语言选英文时还需 English 语言包）

## 1. 安装到 DSH

### 方式 A：在 DSH 里用 Git 仓库地址直接安装（推荐）

1. 打开 DSH，点左侧的 **插件**。
2. 点右上角 **添加插件 → 安装第三方插件**，选 **Git 仓库**。
3. 填入仓库地址：

   ```
   https://github.com/tcw-znjt/nioh3-soul-core-reroll
   ```

4. 确认安装。安装完成后，**已安装** 列表中会出现 **仁王3刷魂核词条助手**。

> 仓库根目录的 `package.json` 和 `cordis.patch.yml` 是 Git 安装用的入口，实际插件代码仍在 `nioh3-soul-core-reroll/` 子目录里。
>
> 如果之前已经从本地目录安装过同名插件，请先在 **插件** 页移除旧的本地安装，再按上面方式安装，避免两个同名包冲突。
>
> 如果你是从旧的 `v0.2` 标签（或更早提交）下载的源码，根目录还没有 `package.json`，Git 安装会报“这个包没有声明组合包”；请改用最新 `main` 分支的源码，或改用下面的本地目录方式安装子文件夹。

### 方式 B：本地目录安装

打开 GitHub 仓库：

**https://github.com/tcw-znjt/nioh3-soul-core-reroll**

点绿色 **Code → Download ZIP**，解压到一个固定目录，例如 `D:\dsh-plugins\`。

如果用 Git：

```powershell
git clone https://github.com/tcw-znjt/nioh3-soul-core-reroll.git
```

然后：

1. 打开 DSH，点左侧的 **插件**。
2. 点右上角 **添加插件 → 安装第三方插件**。
3. 选择从**本地目录/文件夹**安装。
4. 选中解压或克隆出来的**仓库根目录**（它包含 `package.json`），或者选中里面同名的子文件夹 `nioh3-soul-core-reroll`（它也包含 `package.json`、`index.js`、`client.js`）。两个都可以。
5. 安装完成后，**已安装** 列表中会出现 **仁王3刷魂核词条助手**。

随后 DSH 左侧栏也会出现同名入口 **仁王3刷魂核词条助手**，点开就是控制面板。

## 2. 使用前准备

1. 启动 Veyra 或 PeaSyo4Desk，连上 PS5 串流并打开《仁王3》的“魂核变化”界面。
2. 准备按键映射（二选一，取决于你用的软件）：
   - **Veyra**：在 Veyra 里按 `Ctrl+Alt+F1` 打开手柄面板 → **方式** → **键盘鼠标** → **开始键鼠控制**，并确认 `×` 有映射（默认是空格）。
   - **PeaSyo4Desk**：默认使用后台模式，**不需要**键盘映射，也**不需要**把 PeaSyo 切到前台；只要 PeaSyo 正在串流并进入游戏画面即可。如果要在高级设置关闭“PeaSyo 后台模式”回退到前台键盘方式，则在 PeaSyo 设置 → **键盘映射 / Keyboard mapping** 里确认 **Cross（×）** 绑定了按键（当前是 `K`，另外 `Enter` 也绑定了 Cross）。插件会自动读取 PeaSyo 的 `%APPDATA%\peasyo4desk\config.json`，不需要重复填写。PeaSyo 的 “Remote keyboard input（远程键盘输入）” 是 PS5 文字输入开关，与手柄映射无关，不需要打开。
3. 回到 DSH 的 **仁王3刷魂核词条助手**：
   - 选择 `veyra_qml_ui · Veyra ...` 或 `PeaSyo4Desk · PeaSyo` 窗口；
   - 在“词条名称 / 效果”中逐行填写目标（效果可留空）；
   - 如果所有目标都只填写词条名称、没有填写效果，可勾选 **整个候补列表检测**；
   - 需要精确匹配时勾选 **严格匹配**；
   - 首次使用可点 **试检当前画面**（不按键）；
   - 然后点 **开始循环**。

启动循环或试检当前画面时，插件会自动把目标窗口客户区调整为 16:9（默认 `1920×1080`）；如需其它尺寸，展开 **高级设置 → 窗口尺寸**，填写宽或高（另一边会自动按 16:9 换算）。Veyra 和 PeaSyo 都适用。

运行中：Veyra 或 PeaSyo 前台键盘模式切回 DSH 会自动停止；**PeaSyo 后台模式**不抢焦点、不会因切回 DSH 而停止，可被其他窗口遮挡（但不要最小化 PeaSyo），需要点面板上的 **停止**。Veyra 下还会按 F1 释放键鼠。命中、达到尝试/时间上限、出错或词条名称命中但效果无法确认时，都会停止并提醒。

## 常见问题

- **看不到插件**：刷新 DSH，或重启一次 DSH。
- **安装报“这个包没有声明组合包”**：安装到的是没有根 `package.json` 的旧提交（`v0.2` 标签及更早），或本地选中了外层下载目录。请用最新 `main` 的仓库根目录安装，或选中含 `package.json` 的 `nioh3-soul-core-reroll` 子文件夹。
- **点开始提示 Veyra 未就绪**：先在 Veyra 里启用键盘鼠标模式（见上面第 2 步）。
- **点开始提示 PeaSyo 后台模式未就绪**：确认 PeaSyo 已经点“开始串流”并进入游戏画面（本地 WebSocket 会话只在串流期间存在），并且 PeaSyo 窗口没有最小化。不想用后台模式可在 **高级设置** 关闭“PeaSyo 后台模式”，回退到前台键盘映射。
- **PeaSyo 前台键盘模式点开始提示未就绪**：确认 PeaSyo 已启动过、`%APPDATA%\peasyo4desk\config.json` 存在，并且键盘映射里 Cross（×）绑定了一个可用按键（如 `K`）。
- **PeaSyo 前台键盘模式按了没反应**：确认 PeaSyo 窗口在前台且正在串流；插件会先等待约 0.45 秒让 Electron 窗口拿到焦点，再发送映射键。可先在 PeaSyo 设置里确认 Cross 绑定的是 `K`（或其它字母键）。后台模式则不需要前台或键盘映射。
- **窗口被自动改大小**：这是预期行为：启动/试检前客户区会强制成 16:9。默认 `1920×1080`；可在 **高级设置 → 窗口尺寸** 改成 `1280×720`、`2560×1440` 等，改宽或高另一边会自动联动。
- **辅助程序启动失败**：安装 .NET 9 Desktop Runtime x64；确认 Windows 中文 OCR 可用。
- **设置保存在哪**：`%LOCALAPPDATA%\dsh-nioh3-soul-core-reroll\`。不会上传游戏画面或识别文字。
- **需要更新**：本地目录安装的先执行 `git pull`（或重新下载 ZIP），再在插件页重新加载/重装；Git 仓库安装的按插件页提示更新或移除后重装。
