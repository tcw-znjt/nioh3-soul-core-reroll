import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  AutopilotService, buildWholeListCandidateRows, CANDIDATE_LAYOUTS, matchCandidateRows,
  vkLabel,
} from '../lib/service.js'
import { detectSoftware, layoutForTarget, peasyoKeyToVk, resolvePeasyoMapping } from '../lib/software.js'

const pluginDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

test('software detection and PeaSyo mapping (Cross = action A, currently mapped to K and Enter)', () => {
  assert.equal(detectSoftware('PeaSyo4Desk'), 'peasyo')
  assert.equal(detectSoftware('peasyo4desk'), 'peasyo')
  assert.equal(detectSoftware('veyra_qml_ui'), 'veyra')
  assert.equal(detectSoftware('Veyra'), 'veyra')
  assert.equal(detectSoftware('notepad'), 'other')

  // KeyboardEvent.key values used by PeaSyo's settings UI.
  assert.equal(peasyoKeyToVk('k'), 75)
  assert.equal(peasyoKeyToVk('K'), 75)
  assert.equal(peasyoKeyToVk('1'), 49)
  assert.equal(peasyoKeyToVk('Enter'), 13)
  assert.equal(peasyoKeyToVk('ArrowLeft'), 37)
  assert.equal(peasyoKeyToVk('not-a-key'), 0)

  const config = {
    settings: {
      resolution: 1080,
      input_mousekeyboard_maping: { jav: 0, j: 'X', k: 'A', Enter: 'A', l: 'B' },
    },
  }
  const mapping = resolvePeasyoMapping(config)
  assert.deepEqual(mapping.keys, ['k', 'Enter'])
  assert.equal(mapping.chosenKey, 'k') // letters are preferred over Enter
  assert.equal(mapping.vk, 75)
  assert.equal(vkLabel(mapping.vk), 'K')

  // The Xbox-style "X" action is Square, not PlayStation Cross.
  assert.equal(resolvePeasyoMapping({ settings: { input_mousekeyboard_maping: { j: 'X' } } }).vk, 0)
  assert.equal(resolvePeasyoMapping({ settings: { input_mousekeyboard_maping: { Enter: 'A' } } }).chosenKey, 'Enter')
})

test('detection layout follows software only (resolution/window independent)', () => {
  // Each software has its own layout object, independent of resolution/window size.
  assert.equal(layoutForTarget({ processName: 'veyra_qml_ui' }).name, 'veyra')
  assert.equal(layoutForTarget({ processName: 'PeaSyo4Desk' }).name, 'peasyo')
  assert.equal(layoutForTarget({ processName: 'notepad' }).name, 'veyra')
  assert.notEqual(CANDIDATE_LAYOUTS.veyra, CANDIDATE_LAYOUTS.peasyo)
  assert.notEqual(CANDIDATE_LAYOUTS.veyra.rows, CANDIDATE_LAYOUTS.peasyo.rows)
})

test('PeaSyo 1080p layout groups the five candidates from real OCR coordinates', () => {
  // Bounds measured from a real DPI-aware PeaSyo client capture (2728x1534) of
  // the in-game "魂核变化" screen, including the "更新列表" button which must be ignored.
  const lines = [
    { text: '候 补 列 表', bounds: [1302, 282, 128, 31] },
    { text: '强 攻 击 伤 害', bounds: [1114, 377, 157, 29] },
    { text: '+ 2 . 1 %', bounds: [1627, 425, 90, 25] },
    { text: '获 得 精 华 增 加 灵 力 （ 无 伤 ）', bounds: [1075, 490, 406, 31] },
    { text: 'C+', bounds: [1661, 538, 43, 25] },
    { text: '陷 入 异 常 状 态 时 赋 予 造 成 伤 害 增 加', bounds: [1070, 603, 536, 31] },
    { text: '陷 入', bounds: [1646, 651, 50, 25] },
    { text: '对 精 力 耗 尽 敌 人 的 近 距 离 伤 害', bounds: [1070, 718, 462, 30] },
    { text: '+ 2 . 5 %', bounds: [1614, 765, 90, 25] },
    { text: '幸 运 （ 地 狱 ）', bounds: [1114, 831, 172, 30] },
    { text: '+ 7', bounds: [1664, 879, 39, 24] },
    { text: '更 新 列 表', bounds: [1325, 971, 126, 31] },
  ]
  const layout = CANDIDATE_LAYOUTS.peasyo
  // The whole-list OCR ROI spans only the five candidate rows; the title above
  // and the "更新列表" button below are outside it.
  const inRows = lines.filter((line) => line.bounds[1] >= layout.rows[0].y0 * 1534 && line.bounds[1] + line.bounds[3] <= layout.rows[4].y1 * 1534)
  const rows = buildWholeListCandidateRows(inRows, 2728, 1534, true, layout)
  assert.equal(rows.length, 5)
  assert.equal(rows[0].nameNorm, '强攻击伤害')
  assert.deepEqual(rows[0].effectNorms, ['2.1%'])
  assert.equal(rows[1].nameNorm, '获得精华增加灵力(无伤)')
  assert.deepEqual(rows[1].effectNorms, ['c+'])
  assert.equal(rows[2].effectNorms.length, 1)
  assert.equal(rows[3].nameNorm, '对精力耗尽敌人的近距离伤害')
  assert.deepEqual(rows[3].effectNorms, ['2.5%'])
  assert.equal(rows[4].nameNorm, '幸运(地狱)')
  assert.deepEqual(rows[4].effectNorms, ['7'])

  assert.equal(matchCandidateRows(rows, [{ name: '对攻击中敌人的近距离伤害', effect: '' }], false, true).matched, false)
  assert.equal(matchCandidateRows(rows, [{ name: '幸运', effect: '7' }], false, true).matched, true)

  // Each software uses its own layout object; both currently share the same
  // full-frame measurements, so the same frame parses identically.
  const veyraRows = buildWholeListCandidateRows(inRows, 2728, 1534, true, CANDIDATE_LAYOUTS.veyra)
  assert.deepEqual(veyraRows.map((row) => row.effectNorms), rows.map((row) => row.effectNorms))
})

function writePeasyoConfig(dir, mapping = { k: 'A', Enter: 'A', j: 'X' }, resolution = 1080) {
  const file = path.join(dir, 'peasyo-config.json')
  fs.writeFileSync(file, JSON.stringify({
    settings: { resolution, keyboard: true, input_mousekeyboard_maping: mapping },
  }), 'utf8')
  return file
}

test('PeaSyo readiness reads the live mapping and reports missing/unbound/unreadable configs', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5a-peasyo-ready-'))
  try {
    const target = { processName: 'PeaSyo4Desk' }
    const missing = new AutopilotService({ pluginDir, dataDir: path.join(dir, 'a'), peasyoConfigPath: path.join(dir, 'missing.json'), log: () => { } })
    assert.equal(missing.getPeasyoReadiness(target).reason, 'config_not_found')
    assert.equal(missing.getPeasyoReadiness({ processName: 'veyra_qml_ui' }).reason, 'not_peasyo')
    await missing.dispose()

    const configPath = writePeasyoConfig(dir)
    const ready = new AutopilotService({ pluginDir, dataDir: path.join(dir, 'b'), peasyoConfigPath: configPath, log: () => { } })
    const readiness = ready.getPeasyoReadiness(target)
    assert.equal(readiness.ready, true)
    assert.equal(readiness.reason, 'ready')
    assert.equal(readiness.key, 'k')
    assert.equal(readiness.vk, 75)
    assert.equal(readiness.keyLabel, 'K')
    assert.equal(readiness.resolution, 1080)
    assert.deepEqual(readiness.keys, ['k', 'Enter'])
    await ready.dispose()

    writePeasyoConfig(dir, { j: 'X', l: 'B' })
    const unbound = new AutopilotService({ pluginDir, dataDir: path.join(dir, 'c'), peasyoConfigPath: configPath, log: () => { } })
    assert.equal(unbound.getPeasyoReadiness(target).reason, 'cross_unbound')
    await unbound.dispose()

    fs.writeFileSync(configPath, '{ not json', 'utf8')
    const broken = new AutopilotService({ pluginDir, dataDir: path.join(dir, 'd'), peasyoConfigPath: configPath, log: () => { } })
    assert.equal(broken.getPeasyoReadiness(target).reason, 'config_unreadable')
    await broken.dispose()
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

/**
 * Stub helper for a PeaSyo target: captures/logs commands and serves the five
 * PeaSyo 1080p candidate rows through the real OCR ROIs the service requests.
 */
function makePeasyoHelper(rows, layout, options = {}) {
  const calls = []
  let presses = 0
  const session = options.session ?? { available: true, sessions: [{ pid: 42, port: 50123 }] }
  const foreground = options.foreground !== false
  return {
    calls,
    async call(cmd, args = {}) {
      calls.push({ cmd, args })
      if (cmd === 'state') return {
        hwnd: String(args.hwnd), processName: 'PeaSyo4Desk', exists: true,
        foreground,
        minimized: options.minimizeAfterPress === true ? presses > 0 : false,
        bounds: [12, 32, 1946, 1151],
      }
      if (cmd === 'peasyoInfo') return session
      if (cmd === 'peasyoProbe') return options.probe ?? { ready: session.available === true, pid: 42, port: 50123, reason: session.available ? 'ready' : 'no_session' }
      if (cmd === 'peasyoPress') {
        if (options.pressError) {
          throw Object.assign(new Error(options.pressError.message || 'ws failed'), {
            name: 'HelperError', code: options.pressError.code || 'peasyo_ws_failed',
          })
        }
        presses++
        return { pressed: true, button: args.button || 'cross', holdMs: args.holdMs, pid: 42, port: 50123, foregroundRequired: false }
      }
      if (cmd === 'activate') return { activated: true, foreground: true }
      if (cmd === 'ensureAspect') return { resized: true, ratio: '16:9', after: { windowW: 1946, windowH: 1151, clientW: 1920, clientH: 1080, aspect: 16 / 9 } }
      if (cmd === 'pressKey') return { pressed: true, foregroundAfter: true }
      if (cmd === 'capture') {
        assert.equal(args.client, true, 'PeaSyo capture must use the client-only frame')
        fs.mkdirSync(path.dirname(args.out), { recursive: true })
        fs.writeFileSync(args.out, Buffer.from([137, 80]))
        return { width: 1920, height: 1080, path: args.out, elapsedMs: 1 }
      }
      if (cmd === 'ocr') {
        const [rx, ry, rw, rh] = String(args.roi).split(',').map(Number)
        const mk = (index) => {
          const band = layout.rows[index]
          const yTop = band.y0 * 1080 + 8
          const name = { text: rows[index].name.split('').join(' '), bounds: [0.39 * 1920, yTop, 0.19 * 1920, 21] }
          const effect = rows[index].effect ? { text: rows[index].effect, bounds: [0.592 * 1920, yTop + 33, 0.035 * 1920, 17] } : null
          return { name, effect }
        }
        let out = []
        if (rh > 0.2) {
          // Whole-list OCR: one pass over all five bands.
          for (let i = 0; i < layout.rows.length; i++) {
            const { name, effect } = mk(i)
            out.push(name, ...(effect ? [effect] : []))
          }
        } else {
          const band = layout.rows.findIndex((b) => ry + rh / 2 >= b.y0 && ry + rh / 2 <= b.y1)
          if (band >= 0) {
            const { name, effect } = mk(band)
            if (rw < 0.1) out = effect ? [effect] : []
            else if (rw < 0.25) out = [name]
            // Band 3 simulates a full-row OCR miss so the effect-only fallback box is exercised.
            else out = band === 3 ? [name] : [name, ...(effect ? [effect] : [])]
          }
        }
        // Language filter mirrors the helper: English passes only see effects.
        if (args.lang === 'en-US') out = out.filter((line) => /^[+\-]?\d|^[A-DS][+\-]?$/iu.test(String(line.text).replace(/\s+/gu, '')))
        return { imageWidth: 1920, imageHeight: 1080, lines: out, text: out.map((line) => line.text).join('\n') }
      }
      if (cmd === 'notify') return { queued: true }
      throw new Error(`Unexpected helper command: ${cmd}`)
    },
  }
}

async function runPeasyoMock({ rows, wholeList, targets, maxAttempts = 3, background = false, options = {}, configPath = null }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5a-peasyo-loop-'))
  const dataDir = path.join(dir, 'data')
  const resolvedConfig = configPath || writePeasyoConfig(dir)
  const layout = CANDIDATE_LAYOUTS.peasyo
  const svc = new AutopilotService({ pluginDir, dataDir, peasyoConfigPath: resolvedConfig, log: () => { } })
  const fake = makePeasyoHelper(rows, layout, options)
  svc.helper.call = fake.call
  await svc.updateSettings({
    input: { peasyoBackground: background },
    detection: { mode: 'text', targets, strict: false, wholeList, ignoreCase: true, ocrLanguage: 'zh-Hans-CN' },
    timing: { settleMs: 200, intervalMs: 20, pressHoldMs: 80, maxAttempts, timeoutMinutes: 1 },
  })
  // selectTarget uses listWindows (helper 'windows'); point it at the fake target.
  const originalList = svc.listWindows.bind(svc)
  svc.listWindows = async () => ({
    windows: [{ hwnd: '4242', pid: 42, processName: 'PeaSyo4Desk', title: 'PeaSyo', isPeasyo: true, isPeaSyo: true, minimized: false, isForeground: false }],
    veyra: null,
    peasyo: svc.getPeasyoReadiness({ processName: 'PeaSyo4Desk' }),
  })
  await svc.selectTarget('4242')
  svc.listWindows = originalList
  let state = await svc.start()
  const deadline = Date.now() + 6000
  while (['starting', 'running', 'stopping'].includes(state.status) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 40))
    state = await svc.getState()
  }
  return { svc, dataDir, state, calls: fake.calls }
}

test('PeaSyo loop: uses K (Cross/A) with client capture, 16:9 resize and no Veyra takeover', async () => {
  const rows = [
    { name: '强攻击伤害', effect: '+2.1%' },
    { name: '获得精华增加灵力（无伤）', effect: 'C+' },
    { name: '对攻击中敌人的近距离伤害', effect: '+2.3%' },
    { name: '对精力耗尽敌人的近距离伤害', effect: '+2.5%' },
    { name: '幸运（地狱）', effect: '+7' },
  ]
  const { svc, dataDir, state, calls } = await runPeasyoMock({
    rows, wholeList: true, targets: [{ name: '对攻击中敌人的近距离伤害', effect: '' }],
  })
  try {
    assert.equal(state.status, 'completed')
    assert.equal(state.reason, 'target-found')
    assert.equal(state.attempts, 1)
    assert.equal(state.software, 'peasyo')
    assert.equal(state.layout, 'peasyo')
    assert.equal(state.input.keyLabel, 'K')
    assert.equal(state.input.mode, 'peasyo-key')
    assert.equal(state.peasyo.ready, true)
    assert.equal(state.settings.input.mode, 'peasyo-key', 'selecting a PeaSyo target auto-selects the PeaSyo scheme')

    const aspectCalls = calls.filter((call) => call.cmd === 'ensureAspect')
    assert.ok(aspectCalls.length >= 1)
    assert.equal(aspectCalls[0].args.clientWidth, 1920)
    assert.equal(aspectCalls[0].args.clientHeight, 1080)
    assert.equal(aspectCalls[0].args.ratio, '16:9')

    const press = calls.filter((call) => call.cmd === 'pressKey')
    assert.equal(press.length, 1)
    assert.equal(press[0].args.vk, 75, 'K must be injected, not J (Square) or Enter')
    assert.equal(press[0].args.modifiers, 0)
    assert.equal(press[0].args.activate, false)
    assert.equal(calls.filter((call) => call.cmd === 'click').length, 0, 'PeaSyo needs no arm click')
    assert.equal(press.some((call) => call.args.vk === 0x70), false, 'no F1 release for PeaSyo')

    const ocrCalls = calls.filter((call) => call.cmd === 'ocr')
    assert.equal(ocrCalls.length, 1, 'whole-list mode reads the list in one pass')
    const roi = String(ocrCalls[0].args.roi).split(',').map(Number)
    const layout = CANDIDATE_LAYOUTS.peasyo
    assert.ok(Math.abs(roi[0] - layout.x0) < 1e-4)
    assert.ok(Math.abs(roi[1] - layout.rows[0].y0) < 1e-4)
    assert.ok(Math.abs(roi[2] - (layout.x1 - layout.x0)) < 1e-4)
    assert.ok(Math.abs(roi[3] - (layout.rows[4].y1 - layout.rows[0].y0)) < 1e-4)
    assert.equal(state.lastAttempt.scanMode, 'whole-list')
    assert.equal(state.lastAttempt.matched, true)
    assert.equal(calls.filter((call) => call.cmd === 'notify').length, 1)
  } finally {
    await svc.dispose()
    fs.rmSync(dataDir, { recursive: true, force: true })
  }
})

test('PeaSyo loop: per-row mode uses the PeaSyo name/effect boxes and never crosses rows', async () => {
  const rows = [
    { name: '强攻击伤害', effect: '+2.1%' },
    { name: '获得精华增加灵力（无伤）', effect: 'C+' },
    { name: '对攻击中敌人的近距离伤害', effect: '+2.3%' },
    { name: '对精力耗尽敌人的近距离伤害', effect: '+2.5%' },
    { name: '幸运（地狱）', effect: '+7' },
  ]
  const { svc, dataDir, state, calls } = await runPeasyoMock({
    rows, wholeList: false, targets: [{ name: '对精力耗尽敌人的近距离伤害', effect: '+2.5%' }],
  })
  try {
    assert.equal(state.status, 'completed')
    assert.equal(state.reason, 'target-found')
    assert.equal(state.attempts, 1)
    assert.equal(state.lastAttempt.scanMode, 'per-row')
    assert.equal(state.lastAttempt.matched, true)
    const ocrCalls = calls.filter((call) => call.cmd === 'ocr')
    assert.ok(ocrCalls.length > 5)
    const layout = CANDIDATE_LAYOUTS.peasyo
    // Every per-row OCR ROI must sit inside the PeaSyo candidate list, never the Veyra region.
    for (const call of ocrCalls) {
      const [rx, ry, rw, rh] = String(call.args.roi).split(',').map(Number)
      assert.ok(rx >= layout.x0 - 1e-4 && rx + rw <= layout.x1 + 1e-4, `ROI x ${rx}+${rw} must stay in the PeaSyo list`)
      assert.ok(rh < 0.12)
      assert.ok(ry >= layout.rows[0].y0 - 1e-4 && ry + rh <= layout.rows[4].y1 + 1e-4, `ROI y ${ry}+${rh} must stay in the PeaSyo rows`)
    }
    // Check the dedicated name and effect boxes for one band (row 4, index 3).
    const band = layout.rows[3]
    const nameCall = ocrCalls.find((call) => {
      const [rx, ry, rw] = String(call.args.roi).split(',').map(Number)
      return call.args.lang === 'zh-Hans-CN' && Math.abs(ry - band.y0) < 1e-4 && Math.abs(rw - (layout.nameX1 - layout.x0)) < 1e-4
    })
    assert.ok(nameCall, 'name box uses the PeaSyo name column width')
    const effectCall = ocrCalls.find((call) => {
      const [rx, ry, rw] = String(call.args.roi).split(',').map(Number)
      return Math.abs(ry - band.y0) < 1e-4 && Math.abs(rx - layout.effectX0) < 1e-4 && Math.abs(rw - (layout.x1 - layout.effectX0)) < 1e-4
    })
    assert.ok(effectCall, 'effect-only fallback box uses PeaSyo effect column')
  } finally {
    await svc.dispose()
    fs.rmSync(dataDir, { recursive: true, force: true })
  }
})

test('PeaSyo background mode: sends Cross over local WebSocket without focus, activation, or keyboard mapping', async () => {
  const rows = [
    { name: '强攻击伤害', effect: '+2.1%' },
    { name: '获得精华增加灵力（无伤）', effect: 'C+' },
    { name: '对攻击中敌人的近距离伤害', effect: '+2.3%' },
    { name: '对精力耗尽敌人的近距离伤害', effect: '+2.5%' },
    { name: '幸运（地狱）', effect: '+7' },
  ]
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5a-peasyo-bg-missing-config-'))
  const missingConfig = path.join(dir, 'not-there.json')
  const { svc, dataDir, state, calls } = await runPeasyoMock({
    rows, wholeList: true, targets: [{ name: '对攻击中敌人的近距离伤害', effect: '' }],
    background: true, options: { foreground: false }, configPath: missingConfig,
  })
  try {
    assert.equal(state.status, 'completed')
    assert.equal(state.reason, 'target-found')
    assert.equal(state.attempts, 1)
    assert.equal(state.software, 'peasyo')
    assert.equal(state.layout, 'peasyo')
    assert.equal(state.input.mode, 'peasyo-ws')
    assert.equal(state.input.keyLabel, 'Cross（后台 WS）')
    assert.equal(state.input.background, true)
    assert.equal(state.settings.input.peasyoBackground, true)
    assert.equal(state.peasyo.transport, 'ws')
    assert.equal(state.peasyo.background, true)
    assert.equal(state.peasyo.ready, true)
    assert.equal(state.peasyo.reason, 'ready')
    assert.equal(state.peasyo.keyboard.ready, false, 'background mode must not depend on the keyboard mapping')
    assert.equal(state.peasyo.session.available, true)

    const probes = calls.filter((call) => call.cmd === 'peasyoProbe')
    assert.equal(probes.length, 1, 'start probes the PeaSyo WS session')
    const wsPresses = calls.filter((call) => call.cmd === 'peasyoPress')
    assert.equal(wsPresses.length, 1)
    assert.equal(wsPresses[0].args.button, 'cross')
    assert.equal(wsPresses[0].args.holdMs, 80)
    assert.equal(calls.filter((call) => call.cmd === 'activate').length, 0, 'background mode must not activate the window')
    assert.equal(calls.filter((call) => call.cmd === 'pressKey').length, 0, 'background mode must not inject keyboard keys')
    assert.equal(calls.filter((call) => call.cmd === 'click').length, 0, 'background mode must not arm Veyra/PeaSyo with clicks')
    assert.ok(calls.filter((call) => call.cmd === 'ensureAspect').length >= 1, '16:9 sizing still applies in background mode')
    const capture = calls.filter((call) => call.cmd === 'capture')
    assert.equal(capture.length, 1)
    assert.equal(capture[0].args.client, true)
    assert.equal(calls.filter((call) => call.cmd === 'ocr').length, 1)
    assert.equal(calls.filter((call) => call.cmd === 'notify').length, 1)
    assert.ok(state.logs.some((entry) => String(entry.text).includes('PeaSyo 后台模式就绪')))
  } finally {
    await svc.dispose()
    fs.rmSync(dataDir, { recursive: true, force: true })
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('PeaSyo background mode: missing stream session blocks start with a clear error, no activation', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5a-peasyo-bg-nosession-'))
  const dataDir = path.join(dir, 'data')
  const configPath = writePeasyoConfig(dir)
  const svc = new AutopilotService({ pluginDir, dataDir, peasyoConfigPath: configPath, log: () => { } })
  const fake = makePeasyoHelper([], CANDIDATE_LAYOUTS.peasyo, {
    foreground: false,
    session: { available: false, sessions: [] },
    probe: { ready: false, reason: 'no_session', sessions: [], attempts: [] },
  })
  svc.helper.call = fake.call
  try {
    await svc.updateSettings({
      input: { peasyoBackground: true },
      detection: { mode: 'text', targets: [{ name: '测试', effect: '' }], strict: false, wholeList: false, ignoreCase: true, ocrLanguage: 'zh-Hans-CN' },
      timing: { settleMs: 200, intervalMs: 20, pressHoldMs: 80, maxAttempts: 1, timeoutMinutes: 1 },
    })
    const originalList = svc.listWindows.bind(svc)
    svc.listWindows = async () => ({
      windows: [{ hwnd: '4242', pid: 42, processName: 'PeaSyo4Desk', title: 'PeaSyo', isPeasyo: true, isPeaSyo: true, minimized: false, isForeground: false }],
      veyra: null,
      peasyo: svc.getPeasyoReadiness({ processName: 'PeaSyo4Desk' }),
    })
    await svc.selectTarget('4242')
    svc.listWindows = originalList

    const before = await svc.getState()
    assert.equal(before.peasyo.transport, 'ws')
    assert.equal(before.peasyo.background, true)
    assert.equal(before.peasyo.ready, false)
    assert.equal(before.peasyo.reason, 'session_missing')
    assert.equal(before.peasyo.keyboard.ready, true, 'keyboard readiness is still reported for the fallback toggle')

    await assert.rejects(() => svc.start(), (error) => {
      assert.equal(error.code, 'peasyo_session_missing')
      assert.match(error.message, /没有检测到 PeaSyo 的活动串流会话/)
      return true
    })
    assert.equal(fake.calls.filter((call) => call.cmd === 'peasyoProbe').length, 1)
    assert.equal(fake.calls.filter((call) => call.cmd === 'peasyoPress').length, 0)
    assert.equal(fake.calls.filter((call) => call.cmd === 'activate').length, 0)
    assert.equal(fake.calls.filter((call) => call.cmd === 'pressKey').length, 0)
    const after = await svc.getState()
    assert.equal(after.status, 'error')
    assert.equal(after.reason, 'peasyo_session_missing')
  } finally {
    await svc.dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('PeaSyo background mode: stops when the window is minimized but continues when it is merely occluded', async () => {
  const rows = [
    { name: '强攻击伤害', effect: '+2.1%' },
    { name: '获得精华增加灵力（无伤）', effect: 'C+' },
    { name: '对攻击中敌人的近距离伤害', effect: '+2.3%' },
    { name: '对精力耗尽敌人的近距离伤害', effect: '+2.5%' },
    { name: '幸运（地狱）', effect: '+7' },
  ]
  const { svc, dataDir, state, calls } = await runPeasyoMock({
    rows, wholeList: true, targets: [{ name: '对攻击中敌人的近距离伤害', effect: '' }],
    background: true, options: { foreground: false, minimizeAfterPress: true },
  })
  try {
    assert.equal(state.status, 'error')
    assert.equal(state.reason, 'window-minimized')
    assert.equal(state.attempts, 1)
    assert.equal(calls.filter((call) => call.cmd === 'peasyoPress').length, 1, 'the press happened while the window was still restored')
    assert.equal(calls.filter((call) => call.cmd === 'capture').length, 0, 'a minimized window is not captured')
    assert.equal(calls.filter((call) => call.cmd === 'activate').length, 0)
  } finally {
    await svc.dispose()
    fs.rmSync(dataDir, { recursive: true, force: true })
  }
})

test('PeaSyo background mode: WS failure mid-run stops with a clear error', async () => {
  const rows = [
    { name: '强攻击伤害', effect: '+2.1%' },
    { name: '获得精华增加灵力（无伤）', effect: 'C+' },
    { name: '对攻击中敌人的近距离伤害', effect: '+2.3%' },
    { name: '对精力耗尽敌人的近距离伤害', effect: '+2.5%' },
    { name: '幸运（地狱）', effect: '+7' },
  ]
  const { svc, dataDir, state, calls } = await runPeasyoMock({
    rows, wholeList: true, targets: [{ name: '对攻击中敌人的近距离伤害', effect: '' }],
    background: true,
    options: { foreground: false, pressError: { code: 'peasyo_ws_failed', message: 'socket closed' } },
  })
  try {
    assert.equal(state.status, 'error')
    assert.equal(state.reason, 'peasyo-session-lost')
    assert.match(state.message, /PeaSyo 后台串流控制不可用/)
    assert.match(state.message, /socket closed/)
    assert.equal(state.attempts, 0)
    assert.equal(calls.filter((call) => call.cmd === 'peasyoPress').length, 1)
    assert.equal(calls.filter((call) => call.cmd === 'capture').length, 0)
  } finally {
    await svc.dispose()
    fs.rmSync(dataDir, { recursive: true, force: true })
  }
})

test('window size override: always normalized to 16:9 and applied to the helper', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5a-window-size-'))
  try {
    const svc = new AutopilotService({ pluginDir, dataDir: dir, log: () => { } })
    const def = (await svc.getState()).settings.window
    assert.deepEqual(def, { width: 1920, height: 1080 })
    assert.deepEqual((await svc.updateSettings({ window: { width: 1280 } })).settings.window, { width: 1280, height: 720 })
    assert.deepEqual((await svc.updateSettings({ window: { height: 720 } })).settings.window, { width: 1280, height: 720 })
    assert.deepEqual((await svc.updateSettings({ window: { width: 2560, height: 999 } })).settings.window, { width: 2560, height: 1440 })
    assert.deepEqual((await svc.updateSettings({ window: { width: 1920, height: 1080 } })).settings.window, { width: 1920, height: 1080 })
    await assert.rejects(() => svc.updateSettings({ window: { width: 100 } }), /窗口宽度/)
    await assert.rejects(() => svc.updateSettings({ window: { height: 5000 } }), /窗口高度/)
    await svc.dispose()

    // Reloading keeps the persisted override; damaged values fall back to 1920x1080.
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ window: { width: 1600, height: 900 } }), 'utf8')
    const reloaded = new AutopilotService({ pluginDir, dataDir: dir, log: () => { } })
    assert.deepEqual((await reloaded.getState()).settings.window, { width: 1600, height: 900 })
    await reloaded.dispose()
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
