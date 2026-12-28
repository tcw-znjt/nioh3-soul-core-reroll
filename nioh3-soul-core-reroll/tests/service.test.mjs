import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  AutopilotService, DEFAULT_SETTINGS, CANDIDATE_LAYOUTS, CANDIDATE_ROW_LAYOUT, buildCandidateRows, buildWholeListCandidateRows, matchCandidateRows,
  normalizeEffectText, parseCandidateRowBoxes, splitLegacyTargetLine,
} from '../lib/service.js'

const pluginDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// Mock frame is 1600x900; coordinates follow the shared full-frame layout
// (CANDIDATE_LAYOUTS.veyra) normalized to it.
const LAYOUT = CANDIDATE_LAYOUTS.veyra
const FRAME_W = 1600
const FRAME_H = 900
const BAND_Y = LAYOUT.rows.map((band) => Math.round((band.y0 + 0.013) * FRAME_H))
const NAME_X = Math.round(0.39 * FRAME_W)
const NAME_W = Math.round(0.185 * FRAME_W)
const EFFECT_X = Math.round(0.592 * FRAME_W)
const EFFECT_W = Math.round(0.04 * FRAME_W)
const EFFECT_DY = 28

function linesFor(rows) {
  const lines = []
  rows.forEach((row, index) => {
    lines.push({ text: row.name.split('').join(' '), bounds: [NAME_X, BAND_Y[index], NAME_W, 20] })
    if (row.effect) lines.push({ text: row.effect, bounds: [EFFECT_X, BAND_Y[index] + EFFECT_DY, EFFECT_W, 17] })
  })
  return lines
}

function bandFromRoi(roi) {
  const [, y, , h] = String(roi).split(',').map(Number)
  const center = y + h / 2
  return CANDIDATE_ROW_LAYOUT.findIndex((band) => center >= band.y0 && center <= band.y1)
}

/** Simulate the helper's per-band OCR. Every #detect call starts with the band-0 name box. */
function makeOcrHandler(rowsForFrame) {
  let frame = -1
  return (args) => {
    const [rx, , width, height] = String(args.roi).split(',').map(Number)
    const rowsNow = () => typeof rowsForFrame === 'function' ? rowsForFrame(frame) : rowsForFrame
    // Whole candidate list: the ROI spans all five bands, so one call covers everything.
    if (height > 0.3) {
      if (args.lang === 'zh-Hans-CN') frame++
      const rows = rowsNow()
      const out = args.lang === 'zh-Hans-CN' && rows ? linesFor(rows) : []
      return { imageWidth: FRAME_W, imageHeight: FRAME_H, lines: out, text: out.map((line) => line.text).join('\n') }
    }
    const band = bandFromRoi(args.roi)
    const isNameBox = Math.abs(width - (LAYOUT.nameX1 - LAYOUT.x0)) < 0.02 && rx < (LAYOUT.x0 + LAYOUT.nameX1) / 2
    const isRowBox = Math.abs(width - (LAYOUT.x1 - LAYOUT.x0)) < 0.02
    const isEffectBox = Math.abs(rx - LAYOUT.effectX0) < 0.01
    if (band === 0 && args.lang === 'zh-Hans-CN' && isNameBox) frame++
    const rows = rowsNow()
    const row = rows?.[band] || null
    const out = []
    if (row) {
      const y = BAND_Y[band]
      const nameLine = { text: row.name.split('').join(' '), bounds: [NAME_X, y, NAME_W, 20] }
      const effectLine = row.effect ? { text: row.effect, bounds: [EFFECT_X, y + EFFECT_DY, EFFECT_W, 17] } : null
      if (args.lang === 'zh-Hans-CN') {
        if (isRowBox) out.push(nameLine, ...(effectLine ? [effectLine] : []))
        else if (isNameBox) out.push(nameLine)
        else if (isEffectBox && effectLine) out.push(effectLine)
      } else if (isRowBox || isEffectBox) {
        if (effectLine) out.push(effectLine)
      }
    }
    return { imageWidth: FRAME_W, imageHeight: FRAME_H, lines: out, text: out.map((line) => line.text).join('\n') }
  }
}

async function runMockLoop({ dataDir, targets, rowsForFrame, targetHandle = '4242', wholeList = false }) {
  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
    target: { hwnd: targetHandle, pid: 42, processName: 'mock-game', processPath: '', title: 'Mock Game' },
    input: { mode: 'key', keyVk: 32, autoArm: false },
    detection: {
      mode: 'text', targets, strict: false, wholeList, ignoreCase: true, ocrLanguage: 'zh-Hans-CN', threshold: 0.86, roi: null, template: null,
    },
    timing: { settleMs: 200, intervalMs: 20, pressHoldMs: 80, maxAttempts: 5, timeoutMinutes: 1 },
  }), 'utf8')
  const svc = new AutopilotService({ pluginDir, dataDir, log: () => { } })
  const calls = []
  const ocr = makeOcrHandler(rowsForFrame)
  svc.helper.call = async (cmd, args = {}) => {
    calls.push({ cmd, args })
    if (cmd === 'state') return { hwnd: String(args.hwnd), pid: 42, processName: 'mock-game', title: 'Mock Game', exists: true, foreground: true, minimized: false, bounds: [0, 0, 1600, 900] }
    if (cmd === 'activate') return { activated: true, foreground: true }
    if (cmd === 'pressKey') return { pressed: true, foregroundAfter: true }
    if (cmd === 'capture') { fs.mkdirSync(path.dirname(args.out), { recursive: true }); fs.writeFileSync(args.out, Buffer.from([137, 80])); return { width: 1600, height: 900, path: args.out, elapsedMs: 1 } }
    if (cmd === 'ocr') return ocr(args)
    if (cmd === 'notify') return { queued: true }
    throw new Error(`Unexpected helper command: ${cmd}`)
  }
  let state = await svc.start()
  const deadline = Date.now() + 5000
  while (['starting', 'running', 'stopping'].includes(state.status) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 40))
    state = await svc.getState()
  }
  return { svc, state, calls }
}

test('per-row boxes: names/effects never cross rows and icon noise is filtered', () => {
  const row4 = parseCandidateRowBoxes(
    [
      { text: '厶 对 伤 害 的 反 映 （ 智 ）', bounds: [920, 625, 300, 30] },
      { text: 'e', bounds: [942, 424, 30, 31] },
    ],
    [],
    [{ text: 'AA—', bounds: [1420, 681, 50, 22] }],
    true, 4,
  )
  assert.equal(row4.nameText, '对伤害的反映（智）')
  assert.deepEqual(row4.effectNorms, ['aa-'])
  const row2 = parseCandidateRowBoxes([{ text: '陷 入 异 常 状 态 时 赋 予 0 昂 灵' }], [], [], false, 2)
  assert.equal(row2.nameText, '陷入异常状态时赋予昂灵')
  assert.deepEqual(row2.effectNorms, [])
})

test('name and effect match as substrings in the same candidate row', () => {
  const rows = buildCandidateRows(linesFor([
    { name: '追击和近身刺击伤害', effect: '+2.3%' },
    { name: '对伤害的反应（武）', effect: 'AA-' },
  ]), 1600, 900, true)
  const check = (name, effect, expected) => assert.equal(matchCandidateRows(rows, [{ name, effect }], false, true).matched, expected)
  check('对伤害的反应', 'AA', true)
  check('对伤害的反应（武）', 'AA-', true)
  check('对伤害的反应（武）', '', true)
  check('对伤害的反应', 'AAA', false)
  check('追击和近身刺击伤害', '9.9%', false) // same effect kind, wrong value
})

test('strict matching requires exact name and exact effect when provided', () => {
  const rows = buildCandidateRows(linesFor([
    { name: '对伤害的反应（武）', effect: 'AA-' },
    { name: '对伤害的反应（心）', effect: 'AA-' },
  ]), 1600, 900, true)
  const strict = (name, effect) => matchCandidateRows(rows, [{ name, effect }], true, true).matched
  assert.equal(strict('对伤害的反应（武）', 'AA-'), true)
  assert.equal(strict('对伤害的反应（武）', 'AA'), false)
  assert.equal(strict('对伤害的反应（武）', ''), true)
  assert.equal(strict('对伤害的反应（心）', 'AA-'), true)
  assert.equal(strict('对伤害的反应', 'AA-'), false)
  assert.equal(strict('追击和近身刺击伤害', 'AA'), false)
})

test('each target row is an independent alternative; effect punctuation is normalized', () => {
  const rows = buildCandidateRows(linesFor([
    { name: '追击和近身刺击伤害', effect: '+2.3%' }, { name: '敌人的麻痹状态累积', effect: '+4.0%' },
  ]), 1600, 900, true)
  assert.equal(normalizeEffectText('+ 8 ， 3 ％'), '8.3%')
  assert.equal(normalizeEffectText('一 0 ， 8 ％'), '-0.8%')
  const targets = [{ name: '不存在的词条', effect: 'AA' }, { name: '追击和近身刺击伤害', effect: '2.3%' }]
  assert.equal(matchCandidateRows(rows, targets, false, true).matched, true)
  assert.equal(matchCandidateRows(rows, [{ name: ' enemies', effect: '' }, { name: '敌人的麻痹', effect: '4.0' }], false, true).matched, true)
})

test('effect matching: real 17 accepts 1, 7 and 17, rejects 171 in loose mode; strict accepts only 17', () => {
  const rows = buildCandidateRows(linesFor([{ name: '测试效果', effect: '17' }]), 1600, 900, true)
  for (const effect of ['1', '7', '17']) assert.equal(matchCandidateRows(rows, [{ name: '测试效果', effect }], false, true).matched, true)
  assert.equal(matchCandidateRows(rows, [{ name: '测试效果', effect: '171' }], false, true).matched, false)
  assert.equal(matchCandidateRows(rows, [{ name: '测试效果', effect: '17' }], true, true).matched, true)
  assert.equal(matchCandidateRows(rows, [{ name: '测试效果', effect: '1' }], true, true).matched, false)
})

test('fallback: name match + missing recognized effect stops; recognized wrong same-type effect continues', () => {
  const missing = buildCandidateRows(linesFor([{ name: '对伤害的反映（刚）', effect: '' }]), 1600, 900, true)
  const fallback = matchCandidateRows(missing, [{ name: '反映', effect: 'B' }], false, true)
  assert.equal(fallback.matched, true)
  assert.equal(fallback.effectUnrecognized, true)
  assert.equal(fallback.effectTypeMismatch, false)
  const wrong = buildCandidateRows(linesFor([{ name: '对伤害的反映（刚）', effect: 'C+' }]), 1600, 900, true)
  const wrongResult = matchCandidateRows(wrong, [{ name: '反映', effect: 'B' }], false, true)
  assert.equal(wrongResult.matched, false)
  assert.equal(wrongResult.effectUnrecognized, false)
})

test('fallback: letter target with numeric effect (or numeric target with letter effect) stops for review', () => {
  const numericRow = buildCandidateRows(linesFor([{ name: '对伤害的反映（刚）', effect: '17' }]), 1600, 900, true)
  const letterTarget = matchCandidateRows(numericRow, [{ name: '反映', effect: 'B' }], false, true)
  assert.equal(letterTarget.matched, true)
  assert.equal(letterTarget.effectTypeMismatch, true)
  assert.equal(letterTarget.effectUnrecognized, false)
  const letterRow = buildCandidateRows(linesFor([{ name: '对伤害的反映（刚）', effect: 'B-' }]), 1600, 900, true)
  const numericTarget = matchCandidateRows(letterRow, [{ name: '反映', effect: '17' }], false, true)
  assert.equal(numericTarget.matched, true)
  assert.equal(numericTarget.effectTypeMismatch, true)
  assert.equal(matchCandidateRows(letterRow, [{ name: '对伤害的反映（刚）', effect: '17' }], true, true).matched, true)
  const normal = matchCandidateRows(letterRow, [{ name: '不存在的词条', effect: '17' }, { name: '反映', effect: 'B' }], false, true)
  assert.equal(normal.matched, true)
  assert.equal(normal.effectTypeMismatch, false)
})

test('legacy free-text target splits into name and effect', () => {
  assert.deepEqual(splitLegacyTargetLine('对伤害的反应（武）AA'), { name: '对伤害的反应（武）', effect: 'AA' })
  assert.deepEqual(splitLegacyTargetLine('幸运 +5'), { name: '幸运', effect: '+5' })
  assert.deepEqual(splitLegacyTargetLine('忍术伤害'), { name: '忍术伤害', effect: '' })
})

test('whole-list rows clean icon noise and match name-only targets', () => {
  const rows = buildWholeListCandidateRows([
    { text: '敌 人 的 0 风 状 态 累 积', bounds: [630, 420, 250, 30] },
    { text: '厶 守 护 灵 技 的 伤 害', bounds: [630, 500, 230, 30] },
    { text: '+ 2 ． 8 ％', bounds: [940, 540, 60, 20] },
  ], 1600, 900, true)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].nameText, '敌人的风状态累积')
  assert.equal(rows[1].nameText, '守护灵技的伤害')
  assert.equal(rows[1].effectNorms.length, 1)
  const result = matchCandidateRows(rows, [{ name: '守护灵技的伤害', effect: '' }], true, true)
  assert.equal(result.matched, true)
})

test('settings: wholeList is validated, saved and loaded', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5a-test-settings-'))
  try {
    const svc = new AutopilotService({ pluginDir, dataDir, log: () => { } })
    const withEffect = await svc.updateSettings({ detection: { wholeList: true, targets: [{ name: '测试', effect: 'AA' }] } })
    assert.equal(withEffect.settings.detection.wholeList, false)
    const state = await svc.updateSettings({ detection: { wholeList: true, targets: [{ name: '测试', effect: '' }] } })
    assert.equal(state.settings.detection.wholeList, true)
    await svc.dispose()
    const reloaded = new AutopilotService({ pluginDir, dataDir, log: () => { } })
    assert.equal((await reloaded.getState()).settings.detection.wholeList, true)
    await reloaded.updateSettings({ detection: { wholeList: false } })
    assert.equal((await reloaded.getState()).settings.detection.wholeList, false)
    await reloaded.dispose()
  } finally { fs.rmSync(dataDir, { recursive: true, force: true }) }
})

test('state machine: whole-list OCR reads the list in one pass for name-only targets', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5a-test-whole-'))
  try {
    const rowsForFrame = [{ name: '追击和近身刺击伤害', effect: '+2.3%' }, { name: '对伤害的反映（刚）', effect: 'AA-' }]
    const { svc, state, calls } = await runMockLoop({
      dataDir, wholeList: true, rowsForFrame, targets: [{ name: '对伤害的反映（刚）', effect: '' }],
    })
    assert.equal(state.status, 'completed')
    assert.equal(state.reason, 'target-found')
    assert.equal(state.attempts, 1)
    const ocrCalls = calls.filter((call) => call.cmd === 'ocr')
    assert.equal(ocrCalls.length, 1)
    const roi = String(ocrCalls[0].args.roi).split(',').map(Number)
    assert.ok(roi[3] > 0.3)
    assert.equal(state.lastAttempt.scanMode, 'whole-list')
    assert.equal(state.lastAttempt.matched, true)
    assert.equal(calls.filter((call) => call.cmd === 'notify').length, 1)
    const result = JSON.parse(fs.readFileSync(path.join(dataDir, 'runs', state.runId, 'result.json'), 'utf8'))
    assert.equal(result.lastAttempt.scanMode, 'whole-list')
    await svc.dispose()
  } finally { fs.rmSync(dataDir, { recursive: true, force: true }) }
})

test('state machine: wholeList setting is ignored when any target has an effect', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5a-test-whole-fallback-'))
  try {
    const { svc, state, calls } = await runMockLoop({
      dataDir, wholeList: true, targets: [{ name: '对伤害的反映（刚）', effect: 'AA-' }],
      rowsForFrame: [{ name: '对伤害的反映（刚）', effect: 'AA-' }],
    })
    assert.equal(state.status, 'completed')
    assert.equal(state.reason, 'target-found')
    const ocrCalls = calls.filter((call) => call.cmd === 'ocr')
    assert.ok(ocrCalls.length > 1)
    for (const call of ocrCalls) {
      const roi = String(call.args.roi).split(',').map(Number)
      assert.ok(roi[3] < 0.5)
    }
    assert.equal(state.lastAttempt.scanMode, 'per-row')
    assert.equal(svc.settings.detection.wholeList, false)
    await svc.dispose()
  } finally { fs.rmSync(dataDir, { recursive: true, force: true }) }
})

test('real loop state machine: two attempts, per-row OCR, hit, stop and notify', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5a-test-'))
  try {
    const rowsForFrame = (frame) => frame === 0
      ? [{ name: '追击和近身刺击伤害', effect: '+2.3%' }]
      : [{ name: '对伤害的反映（刚）', effect: 'AA-' }]
    const { svc, state, calls } = await runMockLoop({ dataDir, targets: [{ name: '对伤害的反映（刚）', effect: 'AA-' }], rowsForFrame })
    assert.equal(state.status, 'completed')
    assert.equal(state.reason, 'target-found')
    assert.equal(state.attempts, 2)
    assert.equal(calls.filter((call) => call.cmd === 'pressKey').length, 2)
    assert.equal(calls.filter((call) => call.cmd === 'notify').length, 1)
    assert.equal(state.lastAttempt.matched, true)
    assert.equal(state.lastAttempt.effectUnrecognized, false)
    assert.equal(state.lastAttempt.effectTypeMismatch, false)
    const result = JSON.parse(fs.readFileSync(path.join(dataDir, 'runs', state.runId, 'result.json'), 'utf8'))
    assert.equal(result.status, 'completed')
    await svc.dispose()
  } finally { fs.rmSync(dataDir, { recursive: true, force: true }) }
})

test('state machine: name match with unrecognized effect stops with fallback reason and notify', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5a-test-fallback-'))
  try {
    const { svc, state, calls } = await runMockLoop({
      dataDir, targets: [{ name: '对伤害的反映（刚）', effect: 'B-' }], rowsForFrame: [{ name: '对伤害的反映（刚）', effect: '' }],
    })
    assert.equal(state.status, 'completed')
    assert.equal(state.reason, 'target-name-fallback')
    assert.equal(state.attempts, 1)
    assert.equal(state.lastAttempt.effectUnrecognized, true)
    assert.match(state.message, /效果未被识别/)
    assert.equal(calls.filter((call) => call.cmd === 'notify').length, 1)
    await svc.dispose()
  } finally { fs.rmSync(dataDir, { recursive: true, force: true }) }
})

test('state machine: letter target vs numeric effect stops with type-mismatch reason and notify', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5a-test-type-'))
  try {
    const { svc, state, calls } = await runMockLoop({
      dataDir, targets: [{ name: '对伤害的反映（刚）', effect: 'B' }], rowsForFrame: [{ name: '对伤害的反映（刚）', effect: '17' }],
    })
    assert.equal(state.status, 'completed')
    assert.equal(state.reason, 'target-effect-type-mismatch')
    assert.equal(state.attempts, 1)
    assert.equal(state.lastAttempt.effectTypeMismatch, true)
    assert.match(state.message, /字母效果.*相反类型/)
    assert.equal(calls.filter((call) => call.cmd === 'notify').length, 1)
    await svc.dispose()
  } finally { fs.rmSync(dataDir, { recursive: true, force: true }) }
})

test('default timing: wait after X is 200 ms and the post-miss interval is 20 ms', () => {
  assert.equal(DEFAULT_SETTINGS.timing.settleMs, 200)
  assert.equal(DEFAULT_SETTINGS.timing.intervalMs, 20)
})
