window.__ModuleLoader__.load({
  id: '@local/nioh3-soul-core-reroll',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useRef, useState } = React;

    const NS = 'nioh3-soul-core-reroll';
    const PANEL_ID = 'nioh3-soul-core-reroll';
    const API_BASE = '/api/nioh3-soul-core-reroll';
    const VERSION = '0.5.0';
    const BUSY = ['starting', 'running', 'stopping'];

    const zh = {
      nav: '仁王3刷魂核词条助手',
      title: '仁王3刷魂核词条助手',
      subtitle: '配合 Veyra 或 PeaSyo4Desk 的 PS5 串流，逐行识别《仁王3》魂核变化的候补词条与效果；自动按 × 刷新，命中目标后停止并提醒。',
      localOnly: '本机运行',
      step1: '选择目标软件',
      step1Hint: '选择正在显示游戏画面的 Veyra 或 PeaSyo4Desk 窗口。PeaSyo 后台模式不会切到前台；Veyra 前台模式启动时会切到前台。',
      windowSelect: '运行中的窗口',
      refresh: '刷新进程',
      noWindows: '没有找到可用的可见窗口',
      windowOption: '{name} · {title}（PID {pid}）',
      unavailable: '窗口不可用',
      targetMissing: '目标窗口已关闭，请刷新并重新选择',
      targetMinimized: '窗口已最小化；请先恢复窗口（可被其他窗口遮挡，但不要最小化）',
      targetBackground: '窗口正常；启动时会自动切到前台',
      targetForeground: '窗口正常，当前在前台',
      veyraTitle: 'Veyra 手柄模拟',
      veyraReady: 'Veyra 已就绪',
      veyraMapping: '× 映射为 {key}',
      veyraDisabledHelp: 'Veyra 的键盘鼠标模拟未启用。请先在 Veyra 打开手柄面板（Ctrl+Alt+F1）→ 方式 → 键盘鼠标，点“开始键鼠控制”后重试。',
      veyraConfigMissing: '未找到 Veyra 的键鼠映射配置，无法确认 × 对应的按键。',
      veyraConfigUnreadable: '无法读取 Veyra 的键鼠映射配置，无法确认 × 对应的按键。',
      veyraCrossUnbound: 'Veyra 的键鼠映射里尚未给 × 绑定按键。',
      veyraCheckFailed: '无法检查 Veyra 状态：{error}',
      targetNotSelected: '选择 Veyra 或 PeaSyo4Desk 窗口后，这里会检查 × 的按键映射。',
      peasyoReady: 'PeaSyo4Desk 已就绪',
      peasyoMapping: '× 映射为 {key}',
      peasyoConfigMissing: '未找到 PeaSyo4Desk 的键盘映射配置文件，无法确认 × 对应的按键。',
      peasyoConfigUnreadable: '无法读取 PeaSyo4Desk 的键盘映射配置文件，无法确认 × 对应的按键。',
      peasyoCrossUnbound: 'PeaSyo4Desk 的键盘映射里还没有按键绑定到 ×（手柄 A 动作）。请在 PeaSyo4Desk 设置中为 × 绑定一个按键。',
      peasyoCheckFailed: '无法检查 PeaSyo4Desk 状态：{error}',
      peasyoNotReadyShort: 'PeaSyo4Desk 尚未就绪，请先确认键盘映射与 × 绑定。',
      peasyoBackground: 'PeaSyo 后台模式（本地 WebSocket，不抢焦点）',
      peasyoBackgroundHint: '默认开启：通过 PeaSyo 自己的本地串流控制发送 ×，不切前台、不接管键鼠，窗口可以被其他窗口遮挡（不要最小化）。关闭后改用键盘映射，需要把 PeaSyo 切到前台。仅对 PeaSyo4Desk 生效。',
      peasyoBackgroundReady: 'PeaSyo 后台模式已就绪（本地 WS，不抢焦点；窗口可被遮挡）',
      peasyoBackgroundSessionMissing: '未检测到 PeaSyo 的活动串流会话。请先在 PeaSyo 开始串流；或关闭“PeaSyo 后台模式”改用前台键盘映射。',
      peasyoBackgroundNotReadyShort: 'PeaSyo 后台模式未就绪：请先开始串流，或关闭后台模式改用前台键盘映射。',
      peasyoBackgroundKeyLabel: 'Cross（后台 WS）',
      targetBackgroundPeasyoBg: '窗口正常；后台模式无需切到前台，可被遮挡',
      disclaimerBackground: 'PeaSyo 后台模式：不会切到前台、不接管键鼠，目标窗口可被其他窗口遮挡（不要最小化）。命中词条、达到次数/时间上限或手动停止时结束。',
      manualStopBackground: '手动停止：点击“停止”。后台模式不会因为切回本页而停止。',
      otherUnsupported: '当前只支持 Veyra 或 PeaSyo4Desk 的自动映射。请选择 Veyra 或 PeaSyo4Desk 窗口；如需直接发送键盘按键，请改用直接按键模式。',
      otherDirectKey: '直接按键模式：将向前台窗口直接发送按键。',
      otherUnsupportedShort: '当前目标不是 Veyra 或 PeaSyo4Desk，请选择受支持的窗口。',
      mappingLabel: '× 按键',
      step2: '设置目标词条',
      step2Hint: '每条目标分开填写候补列表里的词条名称和效果；效果可留空。关闭严格匹配时按部分文字包含匹配，开启后要求名称与效果完全一致。',
      termName: '词条名称',
      termEffect: '效果',
      addRow: '添加一条目标',
      removeRow: '删除这一条目标',
      targetNameRequired: '有一行只填了效果，请补上词条名称。',
      strictMatch: '严格匹配',
      strictHint: '关闭：词条、效果都按部分文字包含匹配。开启：词条名称必须完全一致，填写了效果时效果也必须完全一致。每行目标独立命中。',
      wholeList: '整个候补列表检测',
      wholeListHint: '仅当所有目标只填写词条名称、没有填写效果时可用；勾选后一次识别整个候补列表，跳过逐行检测。填写效果后会自动改回逐行检测。',
      wholeListAutoOff: '已填写效果，整列检测已取消，自动改用逐行检测。',
      scanWholeList: '整列检测',
      scanPerRow: '逐行检测',
      ignoreCase: '忽略大小写',
      ocrLang: '识别语言',
      langZh: '简体中文',
      langEn: 'English',
      testHint: '只识别画面右侧的候补列表区域。首次使用建议“试检当前画面”，确认词条名称和效果都能被 OCR 认出；高亮行可能被漏识。',
      advanced: '高级设置',
      settleMs: '按 × 后等待（毫秒）',
      intervalMs: '未命中后间隔（毫秒）',
      maxAttempts: '最大尝试次数（0 = 不限）',
      timeoutMinutes: '最长运行（分钟）',
      windowSize: '窗口尺寸',
      windowWidth: '宽',
      windowHeight: '高',
      windowReset: '恢复默认',
      windowSizeHint: '启动循环或试检当前画面时会自动把目标窗口客户区调整为该尺寸（默认 1920×1080，16:9）；Veyra 与 PeaSyo 都适用。修改宽或高时，另一边会按 16:9 自动换算。',
      autoArm: '开始时自动点击 Veyra 画面接管键鼠',
      autoArmHint: '仅对 Veyra 生效：结束后会自动按 F1 释放键鼠，不占用你的鼠标键盘。PeaSyo4Desk 无需接管或释放键鼠。',
      statusTitle: '运行状态',
      start: '开始循环',
      starting: '正在准备…',
      stop: '停止',
      stopping: '正在停止…',
      testing: '试检中…',
      test: '试检当前画面',
      attempts: '尝试次数',
      elapsed: '运行时长',
      statusIdle: '待机',
      statusStarting: '准备中',
      statusRunning: '运行中',
      statusStopping: '停止中',
      statusCompleted: '已完成',
      statusStopped: '已停止',
      statusError: '出错',
      idleMessage: '设置好目标词条后点击“开始循环”。',
      disclaimer: '开始后目标软件（Veyra 或 PeaSyo4Desk）会切到前台。Veyra 会接管键鼠；PeaSyo4Desk 只接收映射按键，不接管键鼠。命中词条、达到次数/时间上限，或你切回本页使目标离开前台时，循环会立即停止。',
      manualStop: '手动停止：切回本页会自动停；运行中也可点“停止”。',
      saved: '已保存',
      saveNow: '立即保存',
      saving: '正在保存…',
      unsaved: '未保存',
      saveError: '保存失败：{error}',
      startError: '无法开始：{error}',
      noticeStarted: '循环已开始。',
      noticeTarget: '已切换目标窗口，请确认目标词条。',
      testMatched: '试检命中：{summary}',
      testMissed: '试检未命中：{summary}',
      testFallback: '词条名称命中，但效果未识别（保底），请核对画面：{summary}',
      testTypeMismatch: '词条名称命中，但效果字母/数字类型不一致，请核对画面：{summary}',
      latestTitle: '最近检测画面',
      noScreenshot: '开始运行或试检后，这里会显示最近一次画面。',
      lastResult: '最近一次结果',
      foundBadge: '命中',
      fallbackBadge: '效果未识别',
      typeMismatchBadge: '效果类型不一致',
      missBadge: '未命中',
      recognized: '查看识别到的文字',
      logs: '运行记录',
      noLogs: '还没有运行记录。',
      successTitle: '目标词条已出现，已停止并提醒。',
      fallbackTitle: '词条名称命中，但效果未识别，已按保底停止并提醒。请核对最终画面。',
      typeMismatchTitle: '词条名称命中，但效果的字母/数字类型不一致，已停止并提醒。请核对最终画面。',
      settleWarning: '“按 × 后等待”低于 800 毫秒，容易读到过场画面；建议设为 1000 毫秒以上。',
      timeoutTitle: '已达到最长运行时间。',
      maxTitle: '已达到最大尝试次数。',
      foregroundTitle: '目标窗口离开前台，已自动停止。',
      errorTitle: '运行出错，已停止。',
      stopNote: '已释放键鼠。',
      targetRequired: '请先选择 Veyra 或 PeaSyo4Desk 窗口。',
      contentRequired: '请至少填写一条完整的词条名称。',
      veyraNotReadyShort: 'Veyra 尚未就绪，请先启用键鼠模拟。',
      minutes: '分',
      seconds: '秒',
    };

    const en = {
      nav: 'Nioh 3 soul core affix helper',
      title: 'Nioh 3 soul core affix helper',
      subtitle: 'Works with Veyra or PeaSyo4Desk PS5 streaming to read Nioh 3 soul-core reroll candidates row by row, rerolls with the mapped X button, and stops with an alert when an entry name + effect matches.',
      localOnly: 'Runs locally',
      step1: 'Choose the target app',
      step1Hint: 'Select the Veyra or PeaSyo4Desk window that shows the game. PeaSyo background mode does not switch to the foreground; Veyra foreground mode does on start.',
      windowSelect: 'Visible windows',
      refresh: 'Refresh processes',
      noWindows: 'No visible windows found',
      windowOption: '{name} · {title} (PID {pid})',
      unavailable: 'window unavailable',
      targetMissing: 'The target window closed. Refresh and select it again.',
      targetMinimized: 'The window is minimized; restore it first (it may be covered, but must not be minimized).',
      targetBackground: 'Window is healthy; it will come to the foreground on start.',
      targetForeground: 'Window is healthy and currently in the foreground.',
      veyraTitle: 'Veyra controller simulation',
      veyraReady: 'Veyra is ready',
      veyraMapping: 'X is mapped to {key}',
      veyraDisabledHelp: 'Veyra keyboard/mouse simulation is off. In Veyra open the controller panel (Ctrl+Alt+F1) → Method → Keyboard & mouse, then click “Start keyboard/mouse control” and retry.',
      veyraConfigMissing: 'The Veyra keyboard map could not be found, so the X binding cannot be checked.',
      veyraConfigUnreadable: 'The Veyra keyboard map could not be read, so the X binding cannot be checked.',
      veyraCrossUnbound: 'The Veyra keyboard map has no key bound to X.',
      veyraCheckFailed: 'Could not check Veyra: {error}',
      targetNotSelected: 'Select a Veyra or PeaSyo4Desk window to check the X key mapping here.',
      peasyoReady: 'PeaSyo4Desk is ready',
      peasyoMapping: 'X is mapped to {key}',
      peasyoConfigMissing: 'The PeaSyo4Desk keyboard mapping config could not be found, so the X binding cannot be checked.',
      peasyoConfigUnreadable: 'The PeaSyo4Desk keyboard mapping config could not be read, so the X binding cannot be checked.',
      peasyoCrossUnbound: 'No key is bound to X (PlayStation Cross / action “A”) in PeaSyo4Desk yet. Bind a key to X in PeaSyo4Desk settings.',
      peasyoCheckFailed: 'Could not check PeaSyo4Desk: {error}',
      peasyoNotReadyShort: 'PeaSyo4Desk is not ready. Check its keyboard mapping and X binding first.',
      peasyoBackground: 'PeaSyo background mode (local WebSocket, no focus stealing)',
      peasyoBackgroundHint: 'On by default: sends X through PeaSyo’s own local stream control without switching to the foreground or taking over the keyboard/mouse. The PeaSyo window may be covered by other windows (do not minimize it). Turn off to use the foreground keyboard mapping instead. Applies to PeaSyo4Desk only.',
      peasyoBackgroundReady: 'PeaSyo background mode is ready (local WS, no focus stealing; the window may be covered)',
      peasyoBackgroundSessionMissing: 'No active PeaSyo stream session was detected. Start streaming in PeaSyo first, or turn off “PeaSyo background mode” to use the foreground keyboard mapping.',
      peasyoBackgroundNotReadyShort: 'PeaSyo background mode is not ready: start streaming first, or turn off background mode to use the foreground keyboard mapping.',
      peasyoBackgroundKeyLabel: 'Cross (background WS)',
      targetBackgroundPeasyoBg: 'Window is healthy; background mode needs no foreground and may be covered',
      disclaimerBackground: 'PeaSyo background mode: the window is not brought to the foreground and keyboard/mouse input is not captured. The PeaSyo window may be covered by other windows (do not minimize it). The loop stops on a match, an attempt/time limit, or manual stop.',
      manualStopBackground: 'Manual stop: click Stop. Background mode does not stop when you switch back to this page.',
      otherUnsupported: 'Only Veyra and PeaSyo4Desk auto-mapping are supported. Choose a Veyra or PeaSyo4Desk window, or use direct keyboard mode.',
      otherDirectKey: 'Direct keyboard mode: keys are sent straight to the foreground window.',
      otherUnsupportedShort: 'The target is neither Veyra nor PeaSyo4Desk. Choose a supported window.',
      mappingLabel: 'X key',
      step2: 'Set target entries',
      step2Hint: 'For each target, enter the candidate-list entry name and its effect separately; the effect may be empty. Strict matching is off by default (partial text matching).',
      termName: 'Entry name',
      termEffect: 'Effect',
      addRow: 'Add target',
      removeRow: 'Remove this target',
      targetNameRequired: 'A row has an effect but no entry name. Add the entry name.',
      strictMatch: 'Strict matching',
      strictHint: 'Off: name and effect use partial text matching. On: the name must match exactly, and the effect must also match exactly when provided. Each target row is an independent alternative.',
      wholeList: 'Detect whole candidate list',
      wholeListHint: 'Available when every target has an entry name and no effect. Reads the whole candidate list in one pass instead of row by row; if any effect is filled in, row-by-row detection is used automatically.',
      wholeListAutoOff: 'An effect was entered, so whole-list detection was turned off and row-by-row detection will be used.',
      scanWholeList: 'Whole-list detection',
      scanPerRow: 'Row-by-row detection',
      ignoreCase: 'Ignore case',
      ocrLang: 'OCR language',
      langZh: '简体中文',
      langEn: 'English',
      testHint: 'Only the right-hand candidate list is read. Try “Test current frame” first to confirm OCR sees both parts; highlighted rows may be missed.',
      advanced: 'Advanced settings',
      settleMs: 'Wait after X (ms)',
      intervalMs: 'Delay after a miss (ms)',
      maxAttempts: 'Max attempts (0 = unlimited)',
      timeoutMinutes: 'Max runtime (minutes)',
      windowSize: 'Window size',
      windowWidth: 'Width',
      windowHeight: 'Height',
      windowReset: 'Reset',
      windowSizeHint: 'On Start loop or Test current frame, the target window’s client area is resized to this size (default 1920×1080, 16:9); applies to both Veyra and PeaSyo4Desk. Editing width or height updates the other side to keep 16:9.',
      autoArm: 'Automatically click the Veyra picture to take over keyboard/mouse control',
      autoArmHint: 'Applies to Veyra only: F1 releases keyboard/mouse control when the run ends. PeaSyo4Desk needs no takeover or release.',
      statusTitle: 'Run status',
      start: 'Start loop',
      starting: 'Preparing…',
      stop: 'Stop',
      stopping: 'Stopping…',
      testing: 'Testing…',
      test: 'Test current frame',
      attempts: 'Attempts',
      elapsed: 'Elapsed',
      statusIdle: 'Idle',
      statusStarting: 'Preparing',
      statusRunning: 'Running',
      statusStopping: 'Stopping',
      statusCompleted: 'Completed',
      statusStopped: 'Stopped',
      statusError: 'Error',
      idleMessage: 'Enter target terms, then click “Start loop”.',
      disclaimer: 'On start, the target app (Veyra or PeaSyo4Desk) comes to the foreground. Veyra takes over keyboard/mouse input; PeaSyo4Desk only receives the mapped key and does not capture keyboard/mouse. The loop stops on a match, an attempt/time limit, or when the target loses the foreground because you switched back to this page.',
      manualStop: 'Manual stop: switching back to this page stops the loop automatically, or click Stop while it is running.',
      saved: 'Saved',
      saveNow: 'Save now',
      saving: 'Saving…',
      unsaved: 'Unsaved',
      saveError: 'Save failed: {error}',
      startError: 'Could not start: {error}',
      noticeStarted: 'The loop has started.',
      noticeTarget: 'Target window changed. Confirm your target terms.',
      testMatched: 'Test matched: {summary}',
      testMissed: 'Test missed: {summary}',
      testFallback: 'Entry name matched but its effect was not recognized (safety stop). Verify the frame: {summary}',
      testTypeMismatch: 'Entry name matched but the effect letter/number type disagrees. Verify the frame: {summary}',
      latestTitle: 'Latest checked frame',
      noScreenshot: 'Run the loop or a test to see the latest frame here.',
      lastResult: 'Last result',
      foundBadge: 'Matched',
      fallbackBadge: 'Effect not recognized',
      typeMismatchBadge: 'Effect type mismatch',
      missBadge: 'No match',
      recognized: 'Show recognized text',
      logs: 'Activity',
      noLogs: 'No activity yet.',
      successTitle: 'Target terms appeared. Stopped and alerted.',
      fallbackTitle: 'The entry name matched, but its effect was not recognized. Stopped as a safety fallback; verify the final frame.',
      typeMismatchTitle: 'The entry name matched, but the effect letter/number type disagrees. Stopped and alerted; verify the final frame.',
      settleWarning: 'Wait after X is below 800 ms and may capture a transition frame. Use at least 1000 ms.',
      timeoutTitle: 'Maximum runtime reached.',
      maxTitle: 'Maximum attempts reached.',
      foregroundTitle: 'The target window left the foreground. Stopped automatically.',
      errorTitle: 'The run failed and stopped.',
      stopNote: 'Keyboard/mouse control was released.',
      targetRequired: 'Choose the Veyra or PeaSyo4Desk window first.',
      contentRequired: 'Enter at least one complete target entry name.',
      veyraNotReadyShort: 'Veyra is not ready. Enable keyboard/mouse simulation first.',
      minutes: 'min',
      seconds: 's',
    };

    const clone = (value) => value === undefined ? value : JSON.parse(JSON.stringify(value));
    const payloadOf = (draft) => ({ input: draft.input, detection: draft.detection, timing: draft.timing, window: draft.window });
    const clampNumber = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
    // state.software decides the readiness branch; fall back to the process name
    // only when an older backend does not send it.
    const softwareOfProcess = (processName) => {
      const name = String(processName || '');
      if (/^veyra(_qml_ui)?$/i.test(name)) return 'veyra';
      if (/^peasyo4desk$/i.test(name)) return 'peasyo';
      return 'other';
    };
    const knownSoftware = (value) => (value === 'veyra' || value === 'peasyo' || value === 'other' ? value : '');

    function statusTone(status) {
      if (status === 'completed') return 'success';
      if (status === 'error') return 'error';
      if (status === 'running' || status === 'starting') return 'active';
      if (status === 'stopping') return 'warn';
      return 'idle';
    }

    function formatClock(iso) {
      try { return new Date(iso).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
      catch (_) { return ''; }
    }

    function formatDuration(ms) {
      const total = Math.max(0, Math.floor(ms / 1000));
      const minutes = Math.floor(total / 60);
      const seconds = total % 60;
      return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }

    function Glyph({ name, size = 18 }) {
      const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, style: { flex: '0 0 auto', display: 'block' } };
      if (name === 'refresh') return h('svg', common, h('path', { d: 'M20 11a8.1 8.1 0 0 0-14.5-4.6L3 9' }), h('path', { d: 'M3 4v5h5' }), h('path', { d: 'M4 13a8.1 8.1 0 0 0 14.5 4.6L21 15' }), h('path', { d: 'M21 20v-5h-5' }));
      if (name === 'play') return h('svg', common, h('path', { d: 'M8 5.5v13l10.5-6.5L8 5.5Z', fill: 'currentColor', stroke: 'none' }));
      if (name === 'stop') return h('svg', common, h('rect', { x: 6, y: 6, width: 12, height: 12, rx: 2, fill: 'currentColor', stroke: 'none' }));
      if (name === 'close') return h('svg', common, h('path', { d: 'm6.5 6.5 11 11M17.5 6.5l-11 11' }));
      if (name === 'check') return h('svg', common, h('path', { d: 'm5 12.5 4.3 4.3L19 7.2' }));
      if (name === 'alert') return h('svg', common, h('path', { d: 'M12 4 3.5 19h17L12 4Z' }), h('path', { d: 'M12 9v4.5' }), h('circle', { cx: 12, cy: 16.5, r: 0.8, fill: 'currentColor', stroke: 'none' }));
      if (name === 'eye') return h('svg', common, h('path', { d: 'M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z' }), h('circle', { cx: 12, cy: 12, r: 2.5 }));
      if (name === 'target') return h('svg', common, h('circle', { cx: 12, cy: 12, r: 7 }), h('circle', { cx: 12, cy: 12, r: 2.5 }), h('path', { d: 'M12 2v3M12 19v3M2 12h3M19 12h3' }));
      if (name === 'gamepad') return h('svg', common, h('path', { d: 'M7.5 8.5h9a5 5 0 0 1 4.6 7l-1 2.5a2.4 2.4 0 0 1-4.3.4l-1.2-2H9.4l-1.2 2a2.4 2.4 0 0 1-4.3-.4l-1-2.5a5 5 0 0 1 4.6-7Z' }), h('path', { d: 'M7.5 11.5v3M6 13h3M15.5 12h.01M17.5 14h.01' }));
      return h('svg', common, h('circle', { cx: 12, cy: 12, r: 8 }));
    }

    function NavIcon({ size = 18 }) {
      const s = Math.max(14, Number(size) || 18);
      return h('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true, style: { display: 'block' } },
        h('path', { d: 'M7.5 7.5h9a5 5 0 0 1 4.6 7l-1 2.5a2.4 2.4 0 0 1-4.3.4l-1.2-2H9.4l-1.2 2a2.4 2.4 0 0 1-4.3-.4l-1-2.5a5 5 0 0 1 4.6-7Z', stroke: 'currentColor', strokeWidth: 1.7, strokeLinejoin: 'round' }),
        h('path', { d: 'M7.5 10.6v3M6 12.1h3', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' }),
        h('circle', { cx: 15.5, cy: 11, r: 1.05, fill: 'currentColor' }),
        h('circle', { cx: 17.7, cy: 13.3, r: 1.05, fill: 'currentColor' }),
        h('circle', { cx: 19.2, cy: 5.3, r: 3.1, fill: 'var(--dsw-alias-state-success-primary)' }),
        h('path', { d: 'm17.8 5.3.9.9 1.8-1.9', stroke: 'var(--dsw-alias-bg-base)', strokeWidth: 1.25, strokeLinecap: 'round', strokeLinejoin: 'round' })
      );
    }

    function Toggle({ checked, onChange, children, disabled }) {
      return h('label', { className: 'ps5a-check' },
        h('input', { type: 'checkbox', checked: !!checked, disabled, onChange: (event) => onChange(event.target.checked) }),
        h('span', { className: 'ps5a-checkbox', 'aria-hidden': true }, checked ? h(Glyph, { name: 'check', size: 13 }) : null),
        h('span', null, children)
      );
    }

    function Field({ label, hint, children }) {
      return h('label', { className: 'ps5a-field' },
        h('span', { className: 'ps5a-label' }, label),
        children,
        hint ? h('span', { className: 'ps5a-hint' }, hint) : null
      );
    }

    function StatusBadge({ status, t }) {
      const tone = statusTone(status);
      return h('span', { className: `ps5a-pill ps5a-pill--${tone}` },
        h('span', { className: 'ps5a-dot' }),
        t(`status${status.charAt(0).toUpperCase()}${status.slice(1)}`)
      );
    }

    async function api(path, options = {}) {
      const method = options.method || 'GET';
      const headers = {};
      let body;
      if (options.body !== undefined) {
        headers['content-type'] = 'application/json';
        body = JSON.stringify(options.body);
      }
      if (method !== 'GET') headers['x-nioh3-soul-core-reroll'] = '1';
      let response;
      try { response = await fetch(`${API_BASE}/${path}`, { method, headers, body, cache: 'no-store' }); }
      catch (_) { throw new Error('无法连接本机插件服务 / Local plugin service is unavailable'); }
      let data = null;
      try { data = await response.json(); } catch (_) { }
      if (!response.ok || data?.ok === false) {
        const error = new Error(data?.error?.message || `请求失败 / Request failed (${response.status})`);
        error.code = data?.error?.code || 'http_error';
        throw error;
      }
      return data;
    }

    function makePage(t) {
      return function AutopilotPage() {
        const [state, setState] = useState(null);
        const [windows, setWindows] = useState([]);
        const [windowsLoading, setWindowsLoading] = useState(false);
        const [draft, setDraft] = useState(null);
        const [dirty, setDirty] = useState(false);
        const [saving, setSaving] = useState(false);
        const [busy, setBusy] = useState('');
        const [error, setError] = useState('');
        const [notice, setNotice] = useState('');
        const [noticeTone, setNoticeTone] = useState('info');
        const [now, setNow] = useState(Date.now());
        const [latestHidden, setLatestHidden] = useState(false);
        const draftRef = useRef(null);
        const dirtyRef = useRef(false);
        const savingRef = useRef(false);
        const pendingSaveRef = useRef(false);
        const mountedRef = useRef(true);
        const persistRef = useRef(null);

        const setDraftBoth = (next, nextDirty) => {
          draftRef.current = next;
          dirtyRef.current = nextDirty;
          if (mountedRef.current) {
            setDraft(next);
            setDirty(nextDirty);
          }
        };

        const persistDraft = useCallback(async () => {
          if (!draftRef.current || !dirtyRef.current) return true;
          if (savingRef.current) { pendingSaveRef.current = true; return true; }
          savingRef.current = true;
          pendingSaveRef.current = false;
          if (mountedRef.current) setSaving(true);
          const snapshot = clone(draftRef.current);
          const sentPayload = JSON.stringify(payloadOf(snapshot));
          try {
            const data = await api('settings', { method: 'POST', body: { settings: payloadOf(snapshot) } });
            if (!mountedRef.current) return true;
            setState(data.state);
            if (JSON.stringify(payloadOf(draftRef.current)) === sentPayload) {
              setDraftBoth(clone(data.state.settings), false);
              if (mountedRef.current) { setError(''); }
            } else {
              pendingSaveRef.current = true;
            }
            return true;
          } catch (err) {
            if (mountedRef.current) setError(t('saveError', { error: err.message }));
            return false;
          } finally {
            savingRef.current = false;
            if (mountedRef.current) setSaving(false);
            if (pendingSaveRef.current) {
              pendingSaveRef.current = false;
              setTimeout(() => { if (mountedRef.current) void persistRef.current?.(); }, 0);
            }
          }
        }, [t]);
        persistRef.current = persistDraft;

        useEffect(() => {
          mountedRef.current = true;
          let alive = true;
          let timer = null;
          const load = async () => {
            try {
              const data = await api('state');
              if (!alive) return;
              setState(data.state);
              if (!dirtyRef.current) setDraftBoth(clone(data.state.settings), false);
              setError('');
            } catch (err) {
              if (alive) setError(err.message);
            } finally {
              if (alive) timer = setTimeout(load, 1000);
            }
          };
          void load();
          const tick = setInterval(() => { if (alive) setNow(Date.now()); }, 1000);
          return () => { alive = false; mountedRef.current = false; if (timer) clearTimeout(timer); clearInterval(tick); };
        }, []);

        useEffect(() => {
          if (!dirtyRef.current) return undefined;
          const timer = setTimeout(() => { void persistDraft(); }, 700);
          return () => clearTimeout(timer);
        }, [draft, dirty, persistDraft]);

        const refreshWindows = useCallback(async (announce = false) => {
          if (mountedRef.current) setWindowsLoading(true);
          try {
            const data = await api('windows');
            if (!mountedRef.current) return;
            setWindows(data.windows || []);
            if (announce) setNotice('');
            setError('');
          } catch (err) {
            if (mountedRef.current) setError(err.message);
          } finally {
            if (mountedRef.current) setWindowsLoading(false);
          }
        }, []);

        useEffect(() => { void refreshWindows(); }, [refreshWindows]);

        useEffect(() => {
          if (state && !BUSY.includes(state.status)) {
            setNotice((current) => current === t('noticeStarted') ? '' : current);
          }
        }, [state?.status, t]);

        const status = state?.status || 'idle';
        const isRunning = BUSY.includes(status);
        const software = knownSoftware(state?.software) || softwareOfProcess(draft?.target?.processName);
        const isVeyraTarget = software === 'veyra';
        const isPeasyoTarget = software === 'peasyo';
        const directKeyMode = draft?.input?.mode === 'key';
        const peasyoBackground = isPeasyoTarget && draft?.input?.peasyoBackground !== false;
        const veyraReady = !!state?.veyra?.ready;
        // Both transports are reported so toggling the draft checkbox reflects
        // immediately, before the debounced settings save reaches the backend.
        const peasyoReady = !!(state?.peasyo?.keyboard ? state.peasyo.keyboard.ready : state?.peasyo?.ready);
        const peasyoWsReady = state?.peasyo?.session?.available === true;
        const sourceReady = isVeyraTarget ? veyraReady : isPeasyoTarget ? (peasyoBackground ? peasyoWsReady : peasyoReady) : directKeyMode;
        const resolvedKeyLabel = state?.input?.keyLabel || (software === 'peasyo'
          ? (peasyoBackground ? t('peasyoBackgroundKeyLabel') : (state?.peasyo?.keyboard?.keyLabel || state?.peasyo?.keyLabel))
          : state?.veyra?.keyLabel) || '';
        const targetRows = Array.isArray(draft?.detection?.targets) ? draft.detection.targets : [];
        const displayTargetRows = targetRows.length > 0 ? targetRows : [{ name: '', effect: '' }];
        const hasIncompleteTarget = targetRows.some((row) => String(row?.effect || '').trim() && !String(row?.name || '').trim());
        const completeTargets = targetRows.filter((row) => String(row?.name || '').trim());
        const hasAnyEffect = targetRows.some((row) => String(row?.effect || '').trim());
        const canWholeList = completeTargets.length > 0 && !hasAnyEffect;

        let blockReason = '';
        if (!draft?.target) blockReason = t('targetRequired');
        else if (isVeyraTarget) {
          if (!veyraReady) blockReason = t('veyraNotReadyShort');
        } else if (isPeasyoTarget) {
          if (peasyoBackground) {
            if (!peasyoWsReady) blockReason = t('peasyoBackgroundNotReadyShort');
          } else if (!peasyoReady) blockReason = t('peasyoNotReadyShort');
        } else if (!directKeyMode) blockReason = t('otherUnsupportedShort');
        if (!blockReason) {
          if (hasIncompleteTarget) blockReason = t('targetNameRequired');
          else if (completeTargets.length === 0) blockReason = t('contentRequired');
        }

        const changeDraft = (mutator) => {
          if (!draftRef.current || isRunning) return;
          const next = clone(draftRef.current);
          mutator(next);
          setDraftBoth(next, true);
          setNotice('');
        };

        const ensureTargetRows = (next) => {
          if (!Array.isArray(next.detection.targets) || next.detection.targets.length === 0) {
            next.detection.targets = [{ name: '', effect: '' }];
          }
          return next.detection.targets;
        };

        const updateTargetRow = (index, field, value) => {
          let wholeListAutoOff = false;
          changeDraft((next) => {
            const rows = ensureTargetRows(next);
            while (rows.length <= index) rows.push({ name: '', effect: '' });
            rows[index][field] = value;
            if (field === 'effect' && String(value).trim() && next.detection.wholeList === true) {
              next.detection.wholeList = false;
              wholeListAutoOff = true;
            }
          });
          if (wholeListAutoOff) {
            setNoticeTone('info');
            setNotice(t('wholeListAutoOff'));
          }
        };

        const addTargetRow = () => {
          changeDraft((next) => {
            const rows = ensureTargetRows(next);
            if (rows.length < 12) rows.push({ name: '', effect: '' });
          });
        };

        const removeTargetRow = (index) => {
          changeDraft((next) => {
            const rows = ensureTargetRows(next);
            rows.splice(index, 1);
            if (rows.length === 0) rows.push({ name: '', effect: '' });
          });
        };

        // The window client size is always 16:9; editing one side derives the
        // other. The service clamps to 640..3840 x 360..2160 on save.
        const setWindowWidth = (value) => {
          changeDraft((next) => {
            const width = Math.max(0, Math.round(clampNumber(value)));
            next.window = { width, height: Math.round(width * 9 / 16) };
          });
        };

        const setWindowHeight = (value) => {
          changeDraft((next) => {
            const height = Math.max(0, Math.round(clampNumber(value)));
            next.window = { width: Math.round(height * 16 / 9), height };
          });
        };

        const resetWindowSize = () => {
          changeDraft((next) => { next.window = { width: 1920, height: 1080 }; });
        };

        const syncAfterAction = (serverState) => {
          if (!mountedRef.current) return;
          setState(serverState);
          setDraftBoth(clone(serverState.settings), false);
          setDirty(false);
        };

        const handleTargetChange = async (event) => {
          const hwnd = event.target.value;
          if (!hwnd) return;
          setBusy('target'); setError(''); setNotice('');
          try {
            await persistDraft();
            const data = await api('select-target', { method: 'POST', body: { hwnd } });
            syncAfterAction(data.state);
            setLatestHidden(false);
            setNoticeTone('info');
            setNotice(t('noticeTarget'));
          } catch (err) { setError(err.message); }
          finally { if (mountedRef.current) setBusy(''); }
        };

        const handleTest = async () => {
          if (blockReason) { setError(blockReason); return; }
          setBusy('test'); setError(''); setNotice('');
          try {
            const saved = await persistDraft();
            if (!saved) return;
            const data = await api('test', { method: 'POST' });
            if (!mountedRef.current) return;
            setState(data.state);
            setLatestHidden(false);
            setDraftBoth(clone(data.state.settings), false);
            const d = data.detection;
            setNoticeTone(d.effectTypeMismatch || d.effectUnrecognized ? 'warn' : d.matched ? 'success' : 'info');
            setNotice(d.effectTypeMismatch
              ? t('testTypeMismatch', { summary: d.summary })
              : d.effectUnrecognized
                ? t('testFallback', { summary: d.summary })
                : d.matched
                  ? t('testMatched', { summary: d.summary })
                  : t('testMissed', { summary: d.summary }));
          } catch (err) { setError(err.message); }
          finally { if (mountedRef.current) setBusy(''); }
        };

        const handleStart = async () => {
          if (blockReason) { setError(blockReason); return; }
          setBusy('start'); setError(''); setNotice('');
          try {
            const saved = await persistDraft();
            if (!saved) return;
            const data = await api('start', { method: 'POST' });
            if (!mountedRef.current) return;
            setState(data.state);
            setDraftBoth(clone(data.state.settings), false);
            setLatestHidden(false);
            setNoticeTone('info');
            setNotice(t('noticeStarted'));
          } catch (err) {
            if (!mountedRef.current) return;
            setError(t('startError', { error: err.message }));
            try {
              const polled = await api('state');
              if (mountedRef.current) setState(polled.state);
            } catch (_) { }
          } finally { if (mountedRef.current) setBusy(''); }
        };

        const handleStop = async () => {
          setBusy('stop'); setError(''); setNotice('');
          try {
            const data = await api('stop', { method: 'POST' });
            if (mountedRef.current) setState(data.state);
          } catch (err) { if (mountedRef.current) setError(err.message); }
          finally { if (mountedRef.current) setBusy(''); }
        };

        // Reset the "hide broken image" guard whenever a new shot arrives.
        const latestAt = state?.latestShot?.at ? Date.parse(state.latestShot.at) : 0;
        const testAt = state?.lastTest?.at ? Date.parse(state.lastTest.at) : 0;
        const useLatest = !!state?.latestShot && latestAt >= testAt;
        const useTestPreview = !useLatest && !!state?.lastTest && !!state?.preview;
        const shotId = useLatest ? `latest:${state.latestShot.id}` : useTestPreview ? `preview:${state.preview.id}` : '';
        const shotUrl = useLatest
          ? `${API_BASE}/image/latest?v=${encodeURIComponent(state.latestShot.id)}`
          : useTestPreview ? `${API_BASE}/image/preview?v=${encodeURIComponent(state.preview.id)}` : '';
        useEffect(() => { setLatestHidden(false); }, [shotId]);

        if (!draft || !state) {
          return h('div', { className: 'ps5a-page', 'data-ps5a': 'root' },
            h('div', { className: 'ps5a-wrap' },
              h('div', { className: 'ps5a-loading' },
                h('div', { className: 'ps5a-spinner', 'aria-hidden': true }),
                h('span', null, error || t('statusStarting'))
              ),
              error ? h('div', { className: 'ps5a-alert ps5a-alert--error' }, error) : null
            )
          );
        }

        const targetState = state.targetState;
        const busyAction = busy !== '';
        const displayElapsed = (() => {
          if (!state.startedAt) return 0;
          const start = Date.parse(state.startedAt);
          const end = isRunning || !state.finishedAt ? now : Date.parse(state.finishedAt);
          return Math.max(0, end - start);
        })();
        const attempt = state.lastAttempt || null;
        const resultInfo = [state.lastAttempt, state.lastTest]
          .filter(Boolean)
          .sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0))[0] || null;
        const resultBadge = resultInfo?.effectTypeMismatch
          ? { className: 'ps5a-badge--warn', label: t('typeMismatchBadge') }
          : resultInfo?.effectUnrecognized
            ? { className: 'ps5a-badge--warn', label: t('fallbackBadge') }
            : resultInfo?.matched
              ? { className: 'ps5a-badge--success', label: t('foundBadge') }
              : { className: 'ps5a-badge--muted', label: t('missBadge') };
        const latestLogs = (state.logs || []).slice(-12).reverse();
        const targetOptionMissing = draft.target && !windows.some((w) => String(w.hwnd) === String(draft.target.hwnd));
        // Veyra group first, then PeaSyo, then everything else; foreground and name break ties.
        const windowRank = (w) => (w?.isVeyra ? 0 : (w?.isPeaSyo || softwareOfProcess(w?.processName) === 'peasyo') ? 1 : 2);
        const sortedWindows = windows.slice().sort((a, b) => {
          const rank = windowRank(a) - windowRank(b);
          if (rank !== 0) return rank;
          if (!!b.isForeground !== !!a.isForeground) return b.isForeground ? 1 : -1;
          return String(a.processName).localeCompare(String(b.processName));
        });
        const completedFallback = status === 'completed' && state.reason === 'target-name-fallback';
        const completedTypeMismatch = status === 'completed' && state.reason === 'target-effect-type-mismatch';
        const completedNormal = status === 'completed' && !completedFallback && !completedTypeMismatch;
        const showSettleWarning = Number(draft.timing.settleMs) < 800 && !isRunning;
        const statusLabel = state.status;
        const scanModeLabel = resultInfo?.scanMode === 'whole-list' ? t('scanWholeList') : resultInfo?.scanMode === 'per-row' ? t('scanPerRow') : '';
        const sourceText = !draft.target ? t('targetNotSelected')
          : isVeyraTarget
            ? (state.veyra?.ready ? `${t('veyraReady')} · ${t('veyraMapping', { key: state.veyra.keyLabel })}`
              : state.veyra?.reason === 'config_not_found' ? t('veyraConfigMissing')
              : state.veyra?.reason === 'config_unreadable' ? t('veyraConfigUnreadable')
              : state.veyra?.reason === 'cross_unbound' ? t('veyraCrossUnbound')
              : state.veyra?.error ? t('veyraCheckFailed', { error: state.veyra.error })
              : t('veyraDisabledHelp'))
            : isPeasyoTarget
              ? (peasyoBackground
                  ? (peasyoWsReady ? t('peasyoBackgroundReady')
                    : state.peasyo?.error ? t('peasyoCheckFailed', { error: state.peasyo.error })
                    : state.peasyo?.session?.error ? t('peasyoCheckFailed', { error: state.peasyo.session.error })
                    : t('peasyoBackgroundSessionMissing'))
                  : (peasyoReady ? `${t('peasyoReady')} · ${t('peasyoMapping', { key: state.peasyo.keyLabel })}`
                    : state.peasyo?.reason === 'config_not_found' ? t('peasyoConfigMissing')
                    : state.peasyo?.reason === 'config_unreadable' ? t('peasyoConfigUnreadable')
                    : state.peasyo?.reason === 'cross_unbound' ? t('peasyoCrossUnbound')
                    : state.peasyo?.error ? t('peasyoCheckFailed', { error: state.peasyo.error })
                    : t('peasyoCheckFailed', { error: state.peasyo?.reason || 'unknown' })))
              : directKeyMode ? t('otherDirectKey') : t('otherUnsupported');
        const targetSummary = !draft.target
          ? null
          : targetState && targetState.exists === false
            ? { text: t('targetMissing'), tone: 'error' }
            : targetState?.minimized
              ? { text: t('targetMinimized'), tone: 'warn' }
              : targetState?.foreground
                ? { text: t('targetForeground'), tone: 'success' }
                : { text: peasyoBackground ? t('targetBackgroundPeasyoBg') : t('targetBackground'), tone: 'muted' };

        return h('div', { className: 'ps5a-page', 'data-ps5a': 'root' },
          h('div', { className: 'ps5a-wrap' },
            h('header', { className: 'ps5a-head' },
              h('div', { className: 'ps5a-brandmark', 'aria-hidden': true }, h(Glyph, { name: 'gamepad', size: 24 })),
              h('div', { className: 'ps5a-headtext' },
                h('h1', { className: 'ps5a-title' }, t('title')),
                h('p', { className: 'ps5a-subtitle' }, t('subtitle'))
              ),
              h('span', { className: 'ps5a-local' },
                h('span', { className: 'ps5a-dot ps5a-dot--idle' }), t('localOnly')
              )
            ),

            error ? h('div', { className: 'ps5a-alert ps5a-alert--error', role: 'alert' },
              h(Glyph, { name: 'alert', size: 18 }), h('span', null, error)) : null,
            notice ? h('div', { className: `ps5a-alert ps5a-alert--${noticeTone}`, role: 'status' },
              h(Glyph, { name: noticeTone === 'success' ? 'check' : noticeTone === 'warn' ? 'alert' : 'eye', size: 18 }), h('span', null, notice)) : null,

            h('div', { className: 'ps5a-layout' },
              h('main', { className: 'ps5a-main' },
                h('section', { className: 'ps5a-card' },
                  h('div', { className: 'ps5a-cardhead' },
                    h('span', { className: 'ps5a-step' }, '1'),
                    h('div', null,
                      h('h2', { className: 'ps5a-cardtitle' }, t('step1')),
                      h('p', { className: 'ps5a-cardhint' }, t('step1Hint'))
                    )
                  ),
                  h('div', { className: 'ps5a-row ps5a-row--target' },
                    h('div', { className: 'ps5a-grow' },
                      h(Field, { label: t('windowSelect') },
                        h('select', {
                          className: 'ps5a-select', value: draft.target?.hwnd || '', disabled: isRunning || busyAction,
                          onChange: handleTargetChange, 'aria-label': t('windowSelect'),
                        },
                          h('option', { value: '' }, windows.length === 0 && !windowsLoading ? t('noWindows') : '—'),
                          targetOptionMissing ? h('option', { value: draft.target.hwnd },
                            t('windowOption', { name: draft.target.processName, title: `${draft.target.title} · ${t('unavailable')}`, pid: draft.target.pid })) : null,
                          sortedWindows.map((w) => h('option', { key: w.hwnd, value: String(w.hwnd) },
                            t('windowOption', { name: w.processName, title: w.title, pid: w.pid })))
                        )
                      )
                    ),
                    h('button', { type: 'button', className: 'ps5a-btn ps5a-btn--ghost ps5a-refresh', disabled: isRunning || busyAction || windowsLoading, onClick: () => void refreshWindows() },
                      h(Glyph, { name: 'refresh', size: 16 }), windowsLoading ? `${t('refresh')}…` : t('refresh'))
                  ),
                  targetSummary ? h('div', { className: `ps5a-targetline ps5a-targetline--${targetSummary.tone}` },
                    h('span', { className: 'ps5a-dot' }), h('span', null, targetSummary.text)) : null,
                  h('div', { className: `ps5a-source ${sourceReady ? 'ps5a-source--ready' : ''}` },
                    h('div', { className: 'ps5a-sourceicon' }, h(Glyph, { name: sourceReady ? 'check' : 'gamepad', size: 18 })),
                    h('div', { className: 'ps5a-sourcebody' },
                      h('div', { className: 'ps5a-sourcetitle' }, sourceText)
                    )
                  )
                ),

                h('section', { className: 'ps5a-card' },
                  h('div', { className: 'ps5a-cardhead' },
                    h('span', { className: 'ps5a-step' }, '2'),
                    h('div', null,
                      h('h2', { className: 'ps5a-cardtitle' }, t('step2')),
                      h('p', { className: 'ps5a-cardhint' }, t('step2Hint'))
                    )
                  ),
                  h('div', { className: 'ps5a-targets' },
                    h('div', { className: 'ps5a-targethead', 'aria-hidden': true },
                      h('span', null, t('termName')),
                      h('span', null, t('termEffect')),
                      h('span', null)
                    ),
                    displayTargetRows.map((row, index) => h('div', { className: 'ps5a-targetrow', key: index },
                      h('input', {
                        className: 'ps5a-input', type: 'text', value: String(row?.name || ''),
                        disabled: isRunning, spellCheck: false, autoComplete: 'off', 'aria-label': `${t('termName')} ${index + 1}`,
                        onChange: (event) => updateTargetRow(index, 'name', event.target.value),
                      }),
                      h('input', {
                        className: 'ps5a-input', type: 'text', value: String(row?.effect || ''),
                        disabled: isRunning, spellCheck: false, autoComplete: 'off', 'aria-label': `${t('termEffect')} ${index + 1}`,
                        onChange: (event) => updateTargetRow(index, 'effect', event.target.value),
                      }),
                      h('button', {
                        type: 'button', className: 'ps5a-iconbtn', disabled: isRunning, title: t('removeRow'), 'aria-label': `${t('removeRow')} ${index + 1}`,
                        onClick: () => removeTargetRow(index),
                      }, h(Glyph, { name: 'close', size: 15 }))
                    )),
                    h('button', {
                      type: 'button', className: 'ps5a-btn ps5a-btn--ghost ps5a-addrow', disabled: isRunning || displayTargetRows.length >= 12,
                      onClick: addTargetRow,
                    }, `+ ${t('addRow')}`)
                  ),
                  h('div', { className: 'ps5a-optionsrow' },
                    h(Toggle, { checked: draft.detection.strict === true, disabled: isRunning, onChange: (value) => changeDraft((next) => { next.detection.strict = value; }) }, t('strictMatch')),
                    h(Toggle, { checked: draft.detection.ignoreCase, disabled: isRunning, onChange: (value) => changeDraft((next) => { next.detection.ignoreCase = value; }) }, t('ignoreCase')),
                    h(Toggle, { checked: canWholeList && draft.detection.wholeList === true, disabled: isRunning || !canWholeList, onChange: (value) => changeDraft((next) => { next.detection.wholeList = value; }) }, t('wholeList')),
                    h('label', { className: 'ps5a-inlinefield' },
                      h('span', { className: 'ps5a-label ps5a-label--inline' }, t('ocrLang')),
                      h('select', { className: 'ps5a-select ps5a-select--compact', value: draft.detection.ocrLanguage, disabled: isRunning,
                        onChange: (event) => changeDraft((next) => { next.detection.ocrLanguage = event.target.value; }) },
                        h('option', { value: 'zh-Hans-CN' }, t('langZh')),
                        h('option', { value: 'en-US' }, t('langEn'))
                      )
                    )
                  ),
                  h('p', { className: 'ps5a-hint ps5a-hint--block' }, t('strictHint')),
                  h('p', { className: 'ps5a-hint ps5a-hint--block' }, t('wholeListHint')),
                  h('p', { className: 'ps5a-hint ps5a-hint--block' }, t('testHint'))
                ),

                h('details', { className: 'ps5a-card ps5a-details' },
                  h('summary', { className: 'ps5a-summary' },
                    h('span', { className: 'ps5a-step ps5a-step--muted' }, '3'),
                    h('span', { className: 'ps5a-summarytitle' }, t('advanced')),
                    h('span', { className: 'ps5a-summarychev', 'aria-hidden': true }, '▾')
                  ),
                  h('div', { className: 'ps5a-advancedgrid' },
                    h('div', { className: 'ps5a-field ps5a-windowfield' },
                      h('span', { className: 'ps5a-label' }, t('windowSize')),
                      h('div', { className: 'ps5a-windowrow' },
                        h('label', { className: 'ps5a-windowdim' },
                          h('span', { className: 'ps5a-windowdimlabel' }, t('windowWidth')),
                          h('input', {
                            className: 'ps5a-input', type: 'number', min: 640, max: 3840, step: 16,
                            value: draft.window?.width ?? 1920, disabled: isRunning,
                            'aria-label': `${t('windowSize')} ${t('windowWidth')}`,
                            onChange: (event) => setWindowWidth(event.target.value),
                          })
                        ),
                        h('span', { className: 'ps5a-windowtimes', 'aria-hidden': true }, '×'),
                        h('label', { className: 'ps5a-windowdim' },
                          h('span', { className: 'ps5a-windowdimlabel' }, t('windowHeight')),
                          h('input', {
                            className: 'ps5a-input', type: 'number', min: 360, max: 2160, step: 9,
                            value: draft.window?.height ?? 1080, disabled: isRunning,
                            'aria-label': `${t('windowSize')} ${t('windowHeight')}`,
                            onChange: (event) => setWindowHeight(event.target.value),
                          })
                        ),
                        h('button', {
                          type: 'button', className: 'ps5a-linkbtn', disabled: isRunning,
                          onClick: resetWindowSize,
                        }, t('windowReset'))
                      ),
                      h('p', { className: 'ps5a-hint ps5a-hint--block' }, t('windowSizeHint'))
                    ),
                    h(Field, { label: t('settleMs') },
                      h('input', { className: 'ps5a-input', type: 'number', min: 200, max: 20000, step: 100, value: draft.timing.settleMs, disabled: isRunning,
                        onChange: (event) => changeDraft((next) => { next.timing.settleMs = clampNumber(event.target.value); }) })
                    ),
                    h(Field, { label: t('intervalMs') },
                      h('input', { className: 'ps5a-input', type: 'number', min: 0, max: 5000, step: 50, value: draft.timing.intervalMs, disabled: isRunning,
                        onChange: (event) => changeDraft((next) => { next.timing.intervalMs = clampNumber(event.target.value); }) })
                    ),
                    h(Field, { label: t('maxAttempts') },
                      h('input', { className: 'ps5a-input', type: 'number', min: 0, step: 1, value: draft.timing.maxAttempts, disabled: isRunning,
                        onChange: (event) => changeDraft((next) => { next.timing.maxAttempts = clampNumber(event.target.value); }) })
                    ),
                    h(Field, { label: t('timeoutMinutes') },
                      h('input', { className: 'ps5a-input', type: 'number', min: 1, max: 1440, step: 1, value: draft.timing.timeoutMinutes, disabled: isRunning,
                        onChange: (event) => changeDraft((next) => { next.timing.timeoutMinutes = clampNumber(event.target.value); }) })
                    )
                  ),
                  isVeyraTarget ? h('div', { className: 'ps5a-advancedauto' },
                    h(Toggle, { checked: draft.input.autoArm, disabled: isRunning, onChange: (value) => changeDraft((next) => { next.input.autoArm = value; }) }, t('autoArm')),
                    h('p', { className: 'ps5a-hint' }, t('autoArmHint'))
                  ) : null,
                  isPeasyoTarget ? h('div', { className: 'ps5a-advancedauto' },
                    h(Toggle, { checked: draft.input.peasyoBackground !== false, disabled: isRunning, onChange: (value) => changeDraft((next) => { next.input.peasyoBackground = value; }) }, t('peasyoBackground')),
                    h('p', { className: 'ps5a-hint' }, t('peasyoBackgroundHint'))
                  ) : null
                )
              ),

              h('aside', { className: 'ps5a-side' },
                h('section', { className: 'ps5a-card ps5a-runner' },
                  h('div', { className: 'ps5a-runhead' },
                    h('h2', { className: 'ps5a-cardtitle' }, t('statusTitle')),
                    h(StatusBadge, { status, t }),
                    resolvedKeyLabel ? h('span', { className: 'ps5a-keychip' }, `${t('mappingLabel')} ${resolvedKeyLabel}`) : null
                  ),
                  isRunning ? h('div', { className: 'ps5a-progress', role: 'progressbar', 'aria-label': t('statusRunning'), 'aria-valuetext': `${t('statusRunning')}，${t('attempts')} ${state.attempts || 0}` }, h('span', null)) : null,
                  h('p', { className: `ps5a-message ${completedNormal ? 'ps5a-message--success' : status === 'error' ? 'ps5a-message--error' : ''}`,
                    role: 'status', 'aria-live': 'polite' },
                    status === 'idle' ? t('idleMessage') : state.message
                  ),
                  completedNormal ? h('div', { className: 'ps5a-alert ps5a-alert--success ps5a-alert--panel', role: 'status' },
                    h(Glyph, { name: 'check', size: 18 }), h('span', null, t('successTitle'))) : null,
                  completedFallback ? h('div', { className: 'ps5a-alert ps5a-alert--warn ps5a-alert--panel', role: 'status' },
                    h(Glyph, { name: 'alert', size: 18 }), h('span', null, t('fallbackTitle'))) : null,
                  completedTypeMismatch ? h('div', { className: 'ps5a-alert ps5a-alert--warn ps5a-alert--panel', role: 'status' },
                    h(Glyph, { name: 'alert', size: 18 }), h('span', null, t('typeMismatchTitle'))) : null,
                  status === 'stopped' && state.reason === 'timeout' ? h('div', { className: 'ps5a-alert ps5a-alert--warn ps5a-alert--panel' }, h(Glyph, { name: 'alert', size: 18 }), h('span', null, t('timeoutTitle'))) : null,
                  status === 'stopped' && state.reason === 'max-attempts' ? h('div', { className: 'ps5a-alert ps5a-alert--warn ps5a-alert--panel' }, h(Glyph, { name: 'alert', size: 18 }), h('span', null, t('maxTitle'))) : null,
                  status === 'stopped' && state.reason === 'foreground-lost' ? h('div', { className: 'ps5a-alert ps5a-alert--warn ps5a-alert--panel' }, h(Glyph, { name: 'alert', size: 18 }), h('span', null, t('foregroundTitle'))) : null,
                  status === 'error' ? h('div', { className: 'ps5a-alert ps5a-alert--error ps5a-alert--panel' }, h(Glyph, { name: 'alert', size: 18 }), h('span', null, t('errorTitle'))) : null,

                  h('div', { className: 'ps5a-metrics', 'aria-live': 'polite' },
                    h('div', { className: 'ps5a-metric' },
                      h('span', { className: 'ps5a-metriclabel' }, t('attempts')),
                      h('strong', { className: 'ps5a-metricvalue' }, String(state.attempts || 0))
                    ),
                    h('div', { className: 'ps5a-metric' },
                      h('span', { className: 'ps5a-metriclabel' }, t('elapsed')),
                      h('strong', { className: 'ps5a-metricvalue' }, formatDuration(displayElapsed))
                    ),
                    h('div', { className: 'ps5a-metric' },
                      h('span', { className: 'ps5a-metriclabel' }, t('mappingLabel')),
                      h('strong', { className: 'ps5a-metricvalue ps5a-metricvalue--key' }, resolvedKeyLabel || '—')
                    )
                  ),

                  h('div', { className: 'ps5a-actions' },
                    !isRunning || status === 'starting' ? h('button', {
                        type: 'button', className: 'ps5a-btn ps5a-btn--primary ps5a-btn--start', disabled: busyAction || isRunning || !!blockReason,
                        onClick: () => void handleStart(),
                      }, h(Glyph, { name: busy === 'start' ? 'refresh' : 'play', size: 17 }), busy === 'start' || status === 'starting' ? t('starting') : t('start')) : null,
                    isRunning ? h('button', {
                        type: 'button', className: 'ps5a-btn ps5a-btn--danger ps5a-btn--start', disabled: busyAction || status === 'stopping',
                        onClick: () => void handleStop(),
                      }, h(Glyph, { name: 'stop', size: 17 }), busy === 'stop' || status === 'stopping' ? t('stopping') : t('stop')) : null,
                    h('button', {
                      type: 'button', className: 'ps5a-btn ps5a-btn--secondary', disabled: busyAction || isRunning || !!blockReason,
                      onClick: () => void handleTest(),
                    }, h(Glyph, { name: busy === 'test' ? 'refresh' : 'eye', size: 17 }), busy === 'test' ? t('testing') : t('test'))
                  ),
                  blockReason && !isRunning ? h('p', { className: 'ps5a-blocker', role: 'status' }, blockReason) : null,
                  showSettleWarning ? h('p', { className: 'ps5a-blocker' }, t('settleWarning')) : null,

                  h('p', { className: 'ps5a-footnote' }, peasyoBackground ? t('disclaimerBackground') : t('disclaimer')),
                  h('p', { className: 'ps5a-footnote ps5a-footnote--muted' }, peasyoBackground ? t('manualStopBackground') : t('manualStop')),

                  resultInfo ? h('div', { className: 'ps5a-resultbox' },
                    h('div', { className: 'ps5a-resulthead' },
                      h('span', { className: 'ps5a-label' }, t('lastResult')),
                      h('span', { className: `ps5a-badge ${resultBadge.className}` }, resultBadge.label)
                    ),
                    h('div', { className: 'ps5a-resultline' }, `${resultInfo.attempt ? `#${resultInfo.attempt} · ` : ''}${scanModeLabel ? `${scanModeLabel} · ` : ''}${resultInfo.summary}`),
                    resultInfo.recognized ? h('details', { className: 'ps5a-ocrdetails' },
                      h('summary', null, t('recognized')),
                      h('pre', { className: 'ps5a-ocrtext' }, resultInfo.recognized)
                    ) : null
                  ) : null,

                  h('div', { className: 'ps5a-shot' },
                    h('div', { className: 'ps5a-shothead' }, h('span', { className: 'ps5a-label' }, t('latestTitle'))),
                    shotUrl && !latestHidden
                      ? h('button', { type: 'button', className: 'ps5a-shotwrap', title: t('latestTitle'), onClick: () => window.open(shotUrl, '_blank', 'noopener') },
                          h('img', { className: 'ps5a-shotimg', src: shotUrl, alt: t('latestTitle'), onError: () => setLatestHidden(true) }))
                      : h('p', { className: 'ps5a-empty' }, t('noScreenshot'))
                  ),

                  h('div', { className: 'ps5a-logs' },
                    h('div', { className: 'ps5a-shothead' }, h('span', { className: 'ps5a-label' }, t('logs'))),
                    latestLogs.length ? h('ol', { className: 'ps5a-loglist' },
                      latestLogs.map((entry) => h('li', { key: entry.id, className: `ps5a-log ps5a-log--${entry.level}` },
                        h('span', { className: 'ps5a-logtime' }, formatClock(entry.time)),
                        h('span', { className: 'ps5a-logtext' }, entry.text)
                      ))
                    ) : h('p', { className: 'ps5a-empty' }, t('noLogs'))
                  ),

                  h('div', { className: 'ps5a-savebar' },
                    h('span', { className: `ps5a-savestate ${dirty ? 'ps5a-savestate--dirty' : ''}` }, saving ? t('saving') : dirty ? t('unsaved') : t('saved')),
                    dirty ? h('button', { type: 'button', className: 'ps5a-linkbtn', disabled: saving || isRunning, onClick: () => void persistDraft() }, t('saveNow')) : null
                  )
                )
              )
            ),

            h('footer', { className: 'ps5a-footer' },
              h('span', null, 'Nioh 3 Soul Core Reroll'),
              h('span', { className: 'ps5a-footerdot' }, '·'),
              h('span', null, `v${VERSION}`)
            )
          )
        );
      };
    }

    const css = `
.ps5a-page { height: 100%; min-height: 0; overflow: auto; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }
.ps5a-page *, .ps5a-page *::before, .ps5a-page *::after { box-sizing: border-box; }
.ps5a-wrap { max-width: 1180px; margin: 0 auto; padding: 28px 28px 40px; font-family: inherit; }
.ps5a-head { display: flex; align-items: center; gap: 14px; margin-bottom: 22px; }
.ps5a-brandmark { width: 46px; height: 46px; flex: 0 0 auto; display: grid; place-items: center; color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; }
.ps5a-headtext { min-width: 0; flex: 1 1 auto; }
.ps5a-title { margin: 0; font-size: 25px; line-height: 1.25; font-weight: 680; letter-spacing: -0.01em; color: var(--dsw-alias-label-primary); }
.ps5a-subtitle { margin: 5px 0 0; font-size: 13.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.ps5a-local { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 7px; height: 28px; padding: 0 11px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 600; }
.ps5a-layout { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(320px, 0.92fr); gap: 18px; align-items: start; }
.ps5a-main { min-width: 0; display: flex; flex-direction: column; gap: 16px; }
.ps5a-side { min-width: 0; position: sticky; top: 0; }
.ps5a-card { background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 15px; padding: 18px; }
.ps5a-main > .ps5a-card { display: flex; flex-direction: column; gap: 14px; }
.ps5a-cardhead { display: flex; align-items: flex-start; gap: 11px; }
.ps5a-step { flex: 0 0 auto; width: 24px; height: 24px; display: grid; place-items: center; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary); font-size: 12.5px; font-weight: 700; line-height: 1; }
.ps5a-step--muted { color: var(--dsw-alias-label-secondary); }
.ps5a-cardtitle { margin: 0; font-size: 15.5px; line-height: 1.35; font-weight: 675; letter-spacing: -0.005em; }
.ps5a-cardhint { margin: 4px 0 0; font-size: 12.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.ps5a-row { display: flex; gap: 10px; align-items: flex-end; }
.ps5a-row--target { align-items: flex-end; }
.ps5a-grow { min-width: 0; flex: 1 1 auto; }
.ps5a-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.ps5a-label { font-size: 12px; line-height: 1.4; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.ps5a-label--inline { white-space: nowrap; }
.ps5a-hint { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.ps5a-hint--block { margin: 0; }
.ps5a-input, .ps5a-select, .ps5a-textarea { width: 100%; font: inherit; font-size: 13.5px; line-height: 1.5; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; padding: 8px 10px; outline: none; transition: border-color .12s ease, box-shadow .12s ease; }
.ps5a-select { height: 36px; padding: 0 28px 0 10px; appearance: auto; }
.ps5a-select--compact { width: auto; height: 32px; font-size: 12.5px; }
.ps5a-textarea { min-height: 116px; resize: vertical; line-height: 1.65; }
.ps5a-input:hover:not(:disabled), .ps5a-select:hover:not(:disabled), .ps5a-textarea:hover:not(:disabled) { border-color: var(--dsw-alias-label-secondary); }
.ps5a-input:focus-visible, .ps5a-select:focus-visible, .ps5a-textarea:focus-visible, .ps5a-btn:focus-visible, .ps5a-linkbtn:focus-visible, .ps5a-shotwrap:focus-visible, .ps5a-summary:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.ps5a-input:disabled, .ps5a-select:disabled, .ps5a-textarea:disabled { opacity: .58; cursor: not-allowed; }
.ps5a-refresh { flex: 0 0 auto; }
.ps5a-targetline { display: flex; align-items: center; gap: 7px; margin-top: -5px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.ps5a-targetline .ps5a-dot { background: var(--dsw-alias-state-idle-primary); }
.ps5a-targetline--success .ps5a-dot { background: var(--dsw-alias-state-success-primary); }
.ps5a-targetline--warn .ps5a-dot { background: var(--dsw-alias-state-warn-primary); }
.ps5a-targetline--error { color: var(--dsw-alias-state-error-primary); }
.ps5a-targetline--error .ps5a-dot { background: var(--dsw-alias-state-error-primary); }
.ps5a-source { display: flex; gap: 10px; align-items: flex-start; border-radius: 11px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); padding: 11px 12px; }
.ps5a-source--ready { border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 40%, var(--dsw-alias-border-l1)); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 7%, var(--dsw-alias-bg-base)); }
.ps5a-sourceicon { flex: 0 0 auto; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }
.ps5a-source--ready .ps5a-sourceicon { color: var(--dsw-alias-state-success-primary); }
.ps5a-sourcebody { min-width: 0; padding-top: 3px; }
.ps5a-sourcetitle { font-size: 12.5px; line-height: 1.55; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.ps5a-targets { display: flex; flex-direction: column; gap: 8px; }
.ps5a-targethead, .ps5a-targetrow { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(120px, 0.85fr) 32px; gap: 8px; align-items: center; }
.ps5a-targethead { padding: 0 2px; font-size: 12px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-secondary); }
.ps5a-targetrow .ps5a-input { min-width: 0; }
.ps5a-iconbtn { width: 32px; height: 36px; display: grid; place-items: center; border: 1px solid transparent; border-radius: 9px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; transition: color .12s ease, background .12s ease, border-color .12s ease; }
.ps5a-iconbtn:hover:not(:disabled) { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-base)); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 25%, var(--dsw-alias-border-l1)); }
.ps5a-iconbtn:disabled { opacity: .35; cursor: not-allowed; }
.ps5a-iconbtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.ps5a-addrow { align-self: flex-start; height: 32px; padding: 0 10px; font-size: 12px; color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-border-l1); }
.ps5a-optionsrow { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 18px; }
.ps5a-inlinefield { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.ps5a-check { display: inline-flex; align-items: center; gap: 7px; font-size: 12.5px; color: var(--dsw-alias-label-primary); cursor: pointer; user-select: none; }
.ps5a-check input { position: absolute; opacity: 0; pointer-events: none; width: 1px; height: 1px; }
.ps5a-checkbox { width: 17px; height: 17px; flex: 0 0 auto; display: grid; place-items: center; border-radius: 5px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-bg-base); transition: background .12s ease, border-color .12s ease; }
.ps5a-check input:checked + .ps5a-checkbox { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.ps5a-check input:focus-visible + .ps5a-checkbox { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.ps5a-check input:disabled ~ span { opacity: .6; }
.ps5a-details { padding: 0; }
.ps5a-summary { list-style: none; display: flex; align-items: center; gap: 11px; padding: 14px 18px; cursor: pointer; font-size: 13.5px; font-weight: 650; border-radius: 15px; user-select: none; }
.ps5a-summary::-webkit-details-marker { display: none; }
.ps5a-summarytitle { flex: 1 1 auto; }
.ps5a-summarychev { color: var(--dsw-alias-label-secondary); transition: transform .16s ease; font-size: 15px; }
.ps5a-details[open] .ps5a-summarychev { transform: rotate(180deg); }
.ps5a-advancedgrid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 14px; padding: 2px 18px 16px 53px; }
.ps5a-windowfield { grid-column: 1 / -1; }
.ps5a-windowrow { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
.ps5a-windowdim { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.ps5a-windowdim .ps5a-input { width: 96px; }
.ps5a-windowtimes { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.ps5a-windowrow .ps5a-linkbtn { margin-left: 2px; }
.ps5a-advancedauto { padding: 0 18px 18px 53px; display: flex; flex-direction: column; gap: 5px; }
.ps5a-runner { display: flex; flex-direction: column; gap: 12px; }
.ps5a-runhead { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 9px; }
.ps5a-runhead .ps5a-cardtitle { margin-right: auto; }
.ps5a-pill { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 9px; border-radius: 999px; font-size: 11.5px; font-weight: 650; border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); white-space: nowrap; }
.ps5a-dot { width: 6px; height: 6px; flex: 0 0 auto; border-radius: 50%; background: currentColor; }
.ps5a-pill--idle { color: var(--dsw-alias-state-idle-primary); }
.ps5a-pill--active { color: var(--dsw-alias-brand-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 35%, var(--dsw-alias-border-l1)); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, var(--dsw-alias-bg-layer-2)); }
.ps5a-pill--success { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 38%, var(--dsw-alias-border-l1)); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, var(--dsw-alias-bg-layer-2)); }
.ps5a-pill--warn { color: var(--dsw-alias-state-warn-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 40%, var(--dsw-alias-border-l1)); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, var(--dsw-alias-bg-layer-2)); }
.ps5a-pill--error { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, var(--dsw-alias-border-l1)); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, var(--dsw-alias-bg-layer-2)); }
.ps5a-keychip { display: inline-flex; align-items: center; height: 23px; padding: 0 8px; border-radius: 6px; background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 600; white-space: nowrap; }
.ps5a-progress { height: 4px; border-radius: 999px; overflow: hidden; background: var(--dsw-alias-bg-layer-2); }
.ps5a-progress > span { display: block; width: 36%; height: 100%; border-radius: inherit; background: var(--dsw-alias-brand-primary); animation: ps5a-slide 1.25s ease-in-out infinite; }
@keyframes ps5a-slide { 0% { transform: translateX(-120%); } 100% { transform: translateX(330%); } }
@media (prefers-reduced-motion: reduce) { .ps5a-progress > span { animation: none; width: 100%; opacity: .65; } }
.ps5a-message { margin: 0; font-size: 13px; line-height: 1.62; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.ps5a-message--success { color: var(--dsw-alias-state-success-primary); }
.ps5a-message--error { color: var(--dsw-alias-state-error-primary); }
.ps5a-alert { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); font-size: 12.5px; line-height: 1.55; margin-bottom: 14px; overflow-wrap: anywhere; }
.ps5a-alert--panel { margin-bottom: 0; }
.ps5a-alert--info { color: var(--dsw-alias-label-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 35%, var(--dsw-alias-border-l1)); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, var(--dsw-alias-bg-layer-1)); }
.ps5a-alert--success { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 35%, var(--dsw-alias-border-l1)); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 9%, var(--dsw-alias-bg-layer-1)); }
.ps5a-alert--warn { color: var(--dsw-alias-state-warn-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 35%, var(--dsw-alias-border-l1)); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, var(--dsw-alias-bg-layer-1)); }
.ps5a-alert--error { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 35%, var(--dsw-alias-border-l1)); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-layer-1)); }
.ps5a-metrics { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; }
.ps5a-metric { display: flex; flex-direction: column; gap: 3px; padding: 9px 10px; border-radius: 10px; background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); min-width: 0; }
.ps5a-metriclabel { font-size: 10.5px; font-weight: 600; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ps5a-metricvalue { font-size: 16px; font-weight: 680; line-height: 1.3; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ps5a-metricvalue--key { font-size: 13px; padding-top: 2px; }
.ps5a-actions { display: flex; flex-direction: column; gap: 9px; }
.ps5a-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 36px; padding: 0 13px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-family: inherit; font-size: 13px; font-weight: 620; line-height: 1; cursor: pointer; white-space: nowrap; transition: background .12s ease, border-color .12s ease, opacity .12s ease, transform .06s ease; }
.ps5a-btn:hover:not(:disabled) { border-color: var(--dsw-alias-label-secondary); }
.ps5a-btn:active:not(:disabled) { transform: translateY(1px); }
.ps5a-btn:disabled { opacity: .45; cursor: not-allowed; }
.ps5a-btn--primary { background: var(--dsw-alias-brand-primary); border-color: transparent; color: var(--dsw-alias-bg-base); }
.ps5a-btn--primary:hover:not(:disabled) { border-color: transparent; filter: brightness(1.06); }
.ps5a-btn--danger { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 55%, var(--dsw-alias-border-l2)); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, var(--dsw-alias-bg-base)); }
.ps5a-btn--secondary { background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }
.ps5a-btn--ghost { background: transparent; }
.ps5a-btn--start { height: 43px; font-size: 13.5px; }
.ps5a-refresh { height: 36px; }
.ps5a-blocker { margin: -3px 0 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-warn-primary); }
.ps5a-footnote { margin: 0; font-size: 12px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.ps5a-footnote--muted { margin-top: -6px; }
.ps5a-resultbox { border-top: 1px solid var(--dsw-alias-border-l1); padding-top: 12px; display: flex; flex-direction: column; gap: 7px; }
.ps5a-resulthead { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.ps5a-badge { display: inline-flex; align-items: center; height: 21px; padding: 0 8px; border-radius: 6px; font-size: 11px; font-weight: 650; }
.ps5a-badge--success { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, var(--dsw-alias-bg-base)); }
.ps5a-badge--warn { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, var(--dsw-alias-bg-base)); }
.ps5a-badge--muted { color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); }
.ps5a-resultline { font-size: 12.5px; line-height: 1.55; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.ps5a-ocrdetails summary { cursor: pointer; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.ps5a-ocrtext { margin: 8px 0 0; padding: 9px 10px; max-height: 140px; overflow: auto; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-secondary); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; }
.ps5a-shot, .ps5a-logs { display: flex; flex-direction: column; gap: 8px; }
.ps5a-shothead { display: flex; align-items: center; justify-content: space-between; }
.ps5a-shotwrap { display: block; width: 100%; padding: 0; border-radius: 9px; overflow: hidden; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); cursor: zoom-in; }
.ps5a-shotimg { display: block; width: 100%; height: auto; max-height: 260px; object-fit: contain; }
.ps5a-empty { margin: 0; font-size: 12px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.ps5a-loglist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 1px; max-height: 190px; overflow: auto; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); }
.ps5a-log { display: flex; gap: 8px; align-items: flex-start; padding: 7px 9px; font-size: 11.5px; line-height: 1.5; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.ps5a-log:last-child { border-bottom: 0; }
.ps5a-logtime { flex: 0 0 auto; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; opacity: .85; }
.ps5a-logtext { min-width: 0; overflow-wrap: anywhere; color: var(--dsw-alias-label-primary); }
.ps5a-log--success .ps5a-logtext { color: var(--dsw-alias-state-success-primary); }
.ps5a-log--warn .ps5a-logtext { color: var(--dsw-alias-state-warn-primary); }
.ps5a-log--error .ps5a-logtext { color: var(--dsw-alias-state-error-primary); }
.ps5a-savebar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 2px; }
.ps5a-savestate { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.ps5a-savestate--dirty { color: var(--dsw-alias-state-warn-primary); }
.ps5a-linkbtn { border: 0; padding: 0; background: transparent; color: var(--dsw-alias-brand-primary); font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; }
.ps5a-linkbtn:disabled { opacity: .5; cursor: not-allowed; }
.ps5a-footer { display: flex; align-items: center; gap: 6px; justify-content: center; margin-top: 22px; font-size: 11px; color: var(--dsw-alias-label-secondary); opacity: .9; }
.ps5a-footerdot { opacity: .55; }
.ps5a-loading { min-height: 50vh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.ps5a-spinner { width: 24px; height: 24px; border-radius: 50%; border: 2px solid var(--dsw-alias-border-l2); border-top-color: var(--dsw-alias-brand-primary); animation: ps5a-spin .8s linear infinite; }
@keyframes ps5a-spin { to { transform: rotate(360deg); } }
@media (max-width: 1050px) { .ps5a-layout { grid-template-columns: 1fr; } .ps5a-side { position: static; } .ps5a-wrap { padding: 22px 18px 32px; } }
@media (max-width: 640px) { .ps5a-head { align-items: flex-start; flex-wrap: wrap; } .ps5a-local { margin-left: 60px; } .ps5a-row--target { align-items: stretch; flex-direction: column; } .ps5a-refresh { width: 100%; } .ps5a-targethead { display: none; } .ps5a-targetrow { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 32px; } .ps5a-optionsrow { align-items: flex-start; flex-direction: column; gap: 10px; } .ps5a-inlinefield { margin-left: 0; } .ps5a-advancedgrid { grid-template-columns: 1fr; padding-left: 18px; } .ps5a-advancedauto { padding-left: 18px; } .ps5a-metrics { grid-template-columns: 1fr 1fr; } .ps5a-title { font-size: 22px; } }
`;

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'nioh3-soul-core-reroll: dictionaries');
        const t = ctx.locale.bind(NS);
        const Page = makePage(t);
        // Styles live in a React element so they are removed with the page.
        const StyledPage = function StyledAutopilotPage(props) {
          return h(React.Fragment, null, h('style', { 'data-nioh3-soul-core-reroll-style': 'true' }, css), h(Page, props));
        };
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL_ID, order: 20, label: () => t('nav'),
        }, NavIcon));
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: PANEL_ID,
        }, StyledPage));
      },
    };
  },
});
