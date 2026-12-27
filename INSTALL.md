# 安装教程

## 你需要

- Windows 10/11 64 位
- DeepSeek Harness（DSH）
- [.NET 9 Desktop Runtime x64](https://dotnet.microsoft.com/download/dotnet/9.0)（辅助程序运行需要）
- Veyra，并已能通过它串流 PS5 上的《仁王3》
- Windows 中文 OCR 语言包（简体中文语言包通常已包含；识别语言选英文时还需 English 语言包）

## 1. 下载

打开 GitHub 仓库：

**https://github.com/tcw-znjt/nioh3-soul-core-reroll**

点绿色 **Code → Download ZIP**，解压到一个固定目录，例如 `D:\dsh-plugins\`。

如果用 Git：

```powershell
git clone https://github.com/tcw-znjt/nioh3-soul-core-reroll.git
```

解压或克隆后，找到**里面那个同名子文件夹** `nioh3-soul-core-reroll`，它应该直接包含 `package.json`、`index.js`、`client.js`。

## 2. 安装到 DSH

1. 打开 DSH，点左侧的 **插件**。
2. 点右上角 **添加插件 → 安装第三方插件**。
3. 选择从**本地目录/文件夹**安装。
4. 选中上一步的 `nioh3-soul-core-reroll` 子文件夹（不是外层下载目录），确认安装。
5. 安装完成后，**已安装**列表中会出现 **仁王3刷魂核词条助手**。

随后 DSH 左侧栏也会出现同名入口 **仁王3刷魂核词条助手**，点开就是控制面板。

> 也可以直接选整个仓库目录吗？不行；DSH 要安装的是包含 `package.json` 的那个子文件夹。

## 3. 使用前准备

1. 启动 Veyra，连上 PS5 串流并打开《仁王3》的“魂核变化”界面。
2. 在 Veyra 里按 `Ctrl+Alt+F1` 打开手柄面板 → **方式** → **键盘鼠标** → **开始键鼠控制**，并确认 `×` 有映射（默认是空格）。
3. 回到 DSH 的 **仁王3刷魂核词条助手**：
   - 选择 `veyra_qml_ui · Veyra ...` 窗口；
   - 在“词条名称 / 效果”中逐行填写目标（效果可留空）；
   - 需要精确匹配时勾选 **严格匹配**；
   - 首次使用可点 **试检当前画面**（不按键）；
   - 然后点 **开始循环**。

运行中切回 DSH 会自动停止并释放键鼠。命中、达到尝试/时间上限、出错或词条名称命中但效果无法确认时，都会停止并提醒。

## 常见问题

- **看不到插件**：刷新 DSH，或重启一次 DSH。
- **点开始提示 Veyra 未就绪**：先在 Veyra 里启用键盘鼠标模式（见上面第 3 步）。
- **辅助程序启动失败**：安装 .NET 9 Desktop Runtime x64；确认 Windows 中文 OCR 可用。
- **设置保存在哪**：`%LOCALAPPDATA%\dsh-nioh3-soul-core-reroll\`。不会上传游戏画面或识别文字。
- **需要更新**：重新执行一次 `git pull`，或在 GitHub 重新下载 ZIP 后，用新目录在 DSH 里重新安装即可。
