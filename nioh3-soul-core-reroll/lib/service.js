import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { HelperClient } from './helper-client.js'
import {
  CANDIDATE_LAYOUTS, CANDIDATE_ROW_LAYOUT, PEASYO_CROSS_ACTION, VEYRA_CROSS_ACTION,
  bindingLabel, detectSoftware, layoutForTarget, loadPeasyoConfig, resolvePeasyoMapping, vkLabel,
} from './software.js'

const VEYRA_UNLOCK_VK = 0x70 // F1: release keyboard/mouse capture inside Veyra
// Veyra's "已释放键鼠 / 点击画面开始键鼠控制" overlay sits near the top center
// at a fixed pixel offset, so after forcing the window to 1080p (or another
// 16:9 size) a wider normalized strip is needed to keep the whole overlay.
const ARM_CHECK_ROI = '0.15,0.02,0.7,0.18'
// Legacy coarse ROI of the candidate list, kept for API compatibility.
export const CANDIDATE_ROI = [0.5, 0.3, 0.5, 0.62]
export { CANDIDATE_LAYOUTS, CANDIDATE_ROW_LAYOUT, bindingLabel, detectSoftware, vkLabel } from './software.js'

export const DEFAULT_SETTINGS = Object.freeze({
  target: null,
  input: { mode: 'veyra-key', keyVk: 32, autoArm: true, peasyoBackground: true },
  detection: {
    mode: 'text',
    targets: [{ name: '', effect: '' }],
    strict: false,
    wholeList: false,
    ignoreCase: true,
    ocrLanguage: 'zh-Hans-CN',
    threshold: 0.86,
    roi: null,
    template: null,
  },
  // Target window client area is forced to this 16:9 size before capture.
  // 1920x1080 physical pixels (1080p) is the default; the panel can override it.
  window: { width: 1920, height: 1080 },
  timing: { settleMs: 1600, intervalMs: 300, pressHoldMs: 80, maxAttempts: 0, timeoutMinutes: 120 },
})

export class ServiceError extends Error {
  constructor(code, message, status = 400) {
    super(message || code)
    this.name = 'ServiceError'
    this.code = code
    this.status = status
  }
}

const clone = (value) => value === undefined ? undefined : JSON.parse(JSON.stringify(value))
const nowIso = () => new Date().toISOString()
const safeDelete = (file) => { try { fs.rmSync(file, { force: true }) } catch { } }
const safeReadJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null } }
const sleep = (ms, signal) => new Promise((resolve) => {
  if (signal?.aborted) return resolve()
  const timer = setTimeout(done, Math.max(0, ms))
  function done() {
    clearTimeout(timer)
    signal?.removeEventListener('abort', done)
    resolve()
  }
  signal?.addEventListener('abort', done, { once: true })
})

export function compact(value, ignoreCase) {
  const normalized = String(value || '').normalize('NFKC').replace(/[\s\u200b-\u200d\ufeff]+/gu, '')
  return ignoreCase ? normalized.toLowerCase() : normalized
}

/**
 * OCR often prints a decimal as a comma, reads the decimal point as a middle
 * dot and may drop or add a leading plus. Keep minus signs significant, strip
 * leading plus and normalize all of these so "+8.3%", "8.3%" and "+8,3%" match.
 */
export function normalizeEffectText(value, ignoreCase = false) {
  let text = String(value || '').normalize('NFKC').replace(/[\s\u200b-\u200d\ufeff]+/gu, '')
  text = text.replace(/[−–—]/gu, '-').replace(/[·•]/gu, '.')
  // Windows OCR sometimes renders "%" as "0/0" or "o/o".
  text = text.replace(/0\/0$/u, '%').replace(/o\/o$/iu, '%')
  text = text.replace(/(\d),(\d)/gu, '$1.$2')
  text = text.replace(/^一(?=\d)/gu, '-')
  // OCR commonly reads a trailing grade sign "-" as the Chinese numeral "一".
  text = text.replace(/([a-z])一$/iu, '$1-')
  text = text.replace(/(\d+)\.(\d+)%/gu, (_all, whole, decimals) => `${whole}.${decimals.replace(/0+$/u, '') || '0'}%`)
  text = text.replace(/(\d+)\.%/gu, '$1.0%')
  if (text.startsWith('+')) text = text.slice(1)
  return ignoreCase ? text.toLowerCase() : text
}

/** Classify an effect as letter-grade, numeric, or unknown for safety checks. */
export function effectKind(value) {
  const normalized = normalizeEffectText(value, true)
  const hasLetters = /[a-z]/iu.test(normalized)
  const hasDigits = /\d/u.test(normalized)
  if (hasLetters && !hasDigits) return 'letters'
  if (hasDigits && !hasLetters) return 'numbers'
  return 'unknown'
}

function effectKindLabel(targets, terms) {
  const wanted = new Set(terms || [])
  const kinds = new Set((targets || [])
    .filter((target) => wanted.has(formatTarget(target)))
    .map((target) => effectKind(target.effect))
    .filter((kind) => kind !== 'unknown'))
  if (kinds.size === 1 && kinds.has('letters')) return '字母效果'
  if (kinds.size === 1 && kinds.has('numbers')) return '数字效果'
  return '字母/数字效果'
}

/** Split a legacy free-text line into {name, effect} when the suffix is clearly an effect. */
export function splitLegacyTargetLine(line) {
  const raw = String(line || '').trim()
  if (!raw) return null
  let match = raw.match(/^(.+?)(?:[\t|｜]+|\s{2,}|\s+)([+\-−]?\d+(?:[.,]\d+)?%?|[SABCD]{1,2}[+\-]?)$/iu)
  if (!match) match = raw.match(/^(.+?)((?:[+\-−]?\d+(?:[.,]\d+)?%?)|(?:[SABCD]{1,2}[+\-]?))$/iu)
  if (match && match[1].trim()) return { name: match[1].trim(), effect: match[2].trim() }
  return { name: raw, effect: '' }
}

export function migrateLegacyTargets(text) {
  return String(text || '').split(/\r?\n/gu).map(splitLegacyTargetLine).filter(Boolean)
}

export function formatTarget(target) {
  return target.effect ? `${target.name}｜${target.effect}` : target.name
}

/**
 * Group OCR lines from the candidate list into rows. Names sit on the left of
 * the list; effect values are right-aligned and a little lower than the name's
 * center. Each effect belongs to the nearest preceding name row, so both parts
 * must be present in the same candidate row to count as a hit.
 */
export function buildCandidateRows(lines, imageWidth, imageHeight, ignoreCase = false, layout = CANDIDATE_LAYOUTS.veyra) {
  const effectX = Number(layout?.effectX) || 0.82
  const names = []
  const effects = []
  for (const line of lines || []) {
    const bounds = Array.isArray(line?.bounds) ? line.bounds.map(Number) : null
    if (!bounds || bounds.length !== 4 || bounds.some((value) => !Number.isFinite(value))) continue
    const [x, y, w, h] = bounds
    if (w <= 0 || h <= 0) continue
    const text = String(line.text || '').trim()
    if (!text) continue
    const item = { text, centerY: y + h / 2, x, y, w, h }
    if (x / Math.max(1, imageWidth) >= effectX) effects.push(item)
    else names.push(item)
  }
  // OCR sometimes wraps one long candidate name into two nearby lines. Candidate
  // rows are ~100 px apart at 900p, so merge name fragments that are closer
  // than ~54 px into one logical row before assigning the right-aligned effect.
  const nameGap = Math.max(28, (imageHeight || 900) * 0.06)
  const grouped = []
  for (const item of names.sort((a, b) => a.centerY - b.centerY)) {
    const last = grouped.at(-1)
    if (last && item.centerY - last.lastCenterY <= nameGap) {
      last.items.push(item)
      last.lastCenterY = item.centerY
    } else {
      grouped.push({ items: [item], lastCenterY: item.centerY })
    }
  }
  const rows = grouped.map((group) => {
    const top = Math.min(...group.items.map((item) => item.y))
    const bottom = Math.max(...group.items.map((item) => item.y + item.h))
    const text = group.items.map((item) => item.text).join(' ')
    return {
      nameText: text,
      nameNorm: compact(text, ignoreCase),
      centerY: (top + bottom) / 2,
      topY: top,
      bottomY: bottom,
      effects: [],
      effectNorms: [],
      allNorm: '',
    }
  })
  for (const effect of effects) {
    // Effects are vertically below their own name, and the next candidate row's
    // name can be closer to the effect's center than the current name is. Always
    // attach an effect to the closest name row ABOVE it, never to the next row.
    let owner = null
    for (const row of rows) {
      if (row.centerY <= effect.centerY + 8) owner = row
      else break
    }
    if (owner && effect.centerY - owner.centerY <= Math.max(60, (imageHeight || 900) * 0.095)) owner.effects.push(effect)
  }
  for (const row of rows) {
    row.effects.sort((a, b) => a.centerY - b.centerY)
    row.effectNorms = row.effects.map((item) => normalizeEffectText(item.text, ignoreCase))
    row.allNorm = [row.nameNorm, ...row.effectNorms].join('|')
  }
  return rows
}

/**
 * Whole-list OCR returns every candidate row in one pass. Reuse the coordinate
 * grouping above, then apply the same noise cleanup as the per-row parser so
 * icon fragments and stray digits between CJK characters do not break names.
 */
export function buildWholeListCandidateRows(lines, imageWidth, imageHeight, ignoreCase = false, layout = CANDIDATE_LAYOUTS.veyra) {
  return buildCandidateRows(lines, imageWidth, imageHeight, ignoreCase, layout).map((row) => {
    const nameText = sanitizeBandName([row.nameText])
    const nameNorm = compact(nameText, ignoreCase)
    return {
      ...row,
      nameText,
      nameNorm,
      allNorm: [nameNorm, ...row.effectNorms].join('|'),
    }
  })
}

function sanitizeBandName(pieces) {
  const nonEmpty = (pieces || []).map((piece) => String(piece || '').trim()).filter(Boolean)
  // Isolated one/two-character OCR fragments next to a longer name line are
  // decorative icons (e, t+, +, etc.); drop them without touching real names.
  const filtered = nonEmpty.length > 1 ? nonEmpty.filter((piece) => compact(piece, false).length > 2) : nonEmpty
  let text = filtered.join(' ').replace(/\s+/gu, ' ').trim()
  text = text.replace(/^(?:[eEtTuUrRaAoO]\s*[+\-]?\s*)(?=[\u3400-\u9fff])/u, '')
  text = text.replace(/^[+\-•·▲△▼▽◆◇■□●○★☆✦✧>≫厶]+\s*/u, '')
  // Decorative icon glyphs that OCR sometimes reads as a leading CJK character
  // before the actual "装备品掉落率" affix name.
  text = text.replace(/^(?:蟲|叠|袋)(?=装备品掉落率)/u, '')
  // Decorative glyphs misread as ASCII digits between CJK characters.
  text = text.replace(/(?<=[\u3400-\u9fff])\s*[0-9]+\s*(?=[\u3400-\u9fff])/gu, '')
  text = text.replace(/(?<=[\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/gu, '')
  text = text.replace(/\s*([（）()])\s*/gu, '$1')
  return text.replace(/\s+/gu, ' ').trim()
}

/** Build one candidate row from the OCR lines of its own fixed band. */
export function parseCandidateBand(zhLines, enLines, imageWidth, ignoreCase = false, bandIndex = 0) {
  const width = Number(imageWidth) || 1600
  const effectPattern = /^[+-]?(?:\d+(?:\.\d+)?%?|[a-ds]{1,2}[+-]?)$/iu
  const collectEffects = (lines) => {
    const result = []
    for (const line of lines || []) {
      const raw = String(line?.text || '').trim()
      if (!raw) continue
      const normalized = normalizeEffectText(raw, ignoreCase)
      if (!effectPattern.test(normalized)) continue
      const bounds = Array.isArray(line.bounds) ? line.bounds.map(Number) : null
      if (!bounds || bounds.length !== 4 || !bounds.every(Number.isFinite)) continue
      if ((bounds[0] + bounds[2] / 2) / width < 0.80) continue
      result.push(raw.replace(/\s+/gu, ''))
    }
    return result
  }
  const zhEffects = collectEffects(zhLines)
  const enEffects = collectEffects(enLines)
  const namePieces = (zhLines || [])
    .filter((line) => {
      const raw = String(line?.text || '').trim()
      const bounds = Array.isArray(line.bounds) ? line.bounds.map(Number) : null
      if (!raw || !bounds || bounds.length !== 4 || !bounds.every(Number.isFinite)) return false
      const normalized = normalizeEffectText(raw, ignoreCase)
      return !(effectPattern.test(normalized) && (bounds[0] + bounds[2] / 2) / width >= 0.80)
    })
    .sort((a, b) => (Number(a.bounds[1]) - Number(b.bounds[1])) || (Number(a.bounds[0]) - Number(b.bounds[0])))
    .map((line) => line.text)
  const nameText = sanitizeBandName(namePieces)
  const primaryEffect = zhEffects[0] || enEffects[0] || ''
  const effectNorms = [...new Set([...zhEffects, ...enEffects].map((text) => normalizeEffectText(text, ignoreCase)).filter(Boolean))]
  const nameNorm = compact(nameText, ignoreCase)
  return {
    nameText, nameNorm, bandIndex,
    effects: primaryEffect ? [{ text: primaryEffect }] : [],
    effectNorms,
    allNorm: [nameNorm, ...effectNorms].join('|'),
  }
}

/** Build one candidate row from its separate name box and effect box. */
export function parseCandidateRowBoxes(nameLines, zhEffectLines, enEffectLines, ignoreCase = false, bandIndex = 0) {
  const effectPattern = /^[+-]?(?:\d+(?:\.\d+)?%?|[a-ds]{1,2}[+-]?)$/iu
  const collect = (lines) => (lines || [])
    .map((line) => String(line?.text || '').trim())
    .filter((raw) => raw && effectPattern.test(normalizeEffectText(raw, ignoreCase)))
    .map((raw) => raw.replace(/\s+/gu, ''))
  const nameText = sanitizeBandName((nameLines || []).map((line) => line?.text))
  const zhEffects = collect(zhEffectLines)
  const enEffects = collect(enEffectLines)
  const primaryEffect = zhEffects[0] || enEffects[0] || ''
  const effectNorms = [...new Set([...zhEffects, ...enEffects].map((text) => normalizeEffectText(text, ignoreCase)).filter(Boolean))]
  const nameNorm = compact(nameText, ignoreCase)
  return {
    nameText, nameNorm, bandIndex,
    effects: primaryEffect ? [{ text: primaryEffect }] : [],
    effectNorms,
    allNorm: [nameNorm, ...effectNorms].join('|'),
  }
}

export function matchCandidateRows(rows, targets, strict = false, ignoreCase = false) {
  const details = targets.map((target) => {
    const name = compact(target.name, ignoreCase)
    const effect = normalizeEffectText(target.effect, ignoreCase)
    const targetKind = effectKind(target.effect)
    let matched = false
    let fallback = false
    let typeMismatch = false
    for (const row of rows) {
      const merged = !!effect && row.nameNorm === name + effect
      const nameMatches = strict ? (row.nameNorm === name || merged) : (row.nameNorm.includes(name) || merged)
      if (!nameMatches) continue
      if (!effect) { matched = true; break }
      if (strict && merged) { matched = true; break }
      if (row.effectNorms.length > 0) {
        const effectHit = strict
          ? row.effectNorms.includes(effect)
          : row.effectNorms.some((cell) => cell.includes(effect))
        if (effectHit) { matched = true; break }
        const kinds = row.effectNorms.map(effectKind).filter((kind) => kind !== 'unknown')
        // A letter-grade target reading as a numeric effect (or vice versa) is
        // treated as a likely OCR mismatch: stop and ask the user to verify.
        if (targetKind !== 'unknown' && kinds.length > 0 && kinds.every((kind) => kind !== targetKind)) {
          typeMismatch = true
        }
      } else if (!strict || row.nameNorm === name) {
        // Name matched but OCR captured no effect for this row. Stop
        // conservatively so a missed short effect such as "B-" cannot loop.
        fallback = true
      }
    }
    return { name: target.name, effect: target.effect, matched, fallback: matched ? false : fallback, typeMismatch: matched ? false : typeMismatch }
  })
  // Each configured target is an independent alternative. A normal name+effect
  // hit wins over review stops; type mismatch is more specific than a missing effect.
  const normalMatched = details.some((item) => item.matched)
  const fallbackMatched = details.some((item) => !item.matched && item.fallback)
  const mismatchMatched = details.some((item) => !item.matched && item.typeMismatch)
  const reviewReason = normalMatched ? null : mismatchMatched ? 'type-mismatch' : fallbackMatched ? 'unrecognized' : null
  return {
    matched: normalMatched || reviewReason !== null,
    effectUnrecognized: reviewReason === 'unrecognized',
    effectTypeMismatch: reviewReason === 'type-mismatch',
    reviewReason,
    details,
  }
}

function normalizeNumber(value, fallback, min, max, label) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < min || n > max) throw new ServiceError('invalid_settings', `${label} must be between ${min} and ${max}`)
  return n
}

/**
 * Normalize the manual window-size override. Either dimension may be supplied;
 * the other is derived so the client area always stays exactly 16:9. Width is
 * preferred when both are present.
 */
function normalizeWindowSize(width, height) {
  const hasWidth = width !== undefined && width !== null && width !== ''
  const hasHeight = height !== undefined && height !== null && height !== ''
  if (!hasWidth && !hasHeight) throw new ServiceError('invalid_settings', '请填写窗口宽度或高度')
  let w, h
  if (hasWidth) {
    w = Math.round(Number(width))
    if (!Number.isFinite(w) || w < 640 || w > 3840) throw new ServiceError('invalid_settings', '窗口宽度需在 640 到 3840 之间')
    h = Math.round(w * 9 / 16)
  } else {
    h = Math.round(Number(height))
    if (!Number.isFinite(h) || h < 360 || h > 2160) throw new ServiceError('invalid_settings', '窗口高度需在 360 到 2160 之间')
    w = Math.round(h * 16 / 9)
  }
  return { width: w, height: h }
}

function normalizeRoi(roi) {
  if (roi === null || roi === undefined) return null
  if (!Array.isArray(roi) || roi.length !== 4) throw new ServiceError('invalid_settings', 'roi must be an array of 4 normalized numbers')
  const values = roi.map(Number)
  if (values.some((value) => !Number.isFinite(value))) throw new ServiceError('invalid_settings', 'roi contains a non-number')
  const x = Math.max(0, Math.min(1, values[0]))
  const y = Math.max(0, Math.min(1, values[1]))
  const w = Math.max(0, Math.min(1 - x, values[2]))
  const h = Math.max(0, Math.min(1 - y, values[3]))
  if (w < 0.003 || h < 0.003) throw new ServiceError('invalid_settings', '检测区域太小，请重新框选')
  return [x, y, w, h].map((value) => Math.round(value * 1e6) / 1e6)
}

function mergeLoadedSettings(raw) {
  const merged = clone(DEFAULT_SETTINGS)
  if (!raw || typeof raw !== 'object') return merged
  if (raw.target && typeof raw.target === 'object' && raw.target.hwnd) {
    merged.target = {
      hwnd: String(raw.target.hwnd),
      pid: Number(raw.target.pid) || 0,
      processName: String(raw.target.processName || ''),
      processPath: String(raw.target.processPath || ''),
      title: String(raw.target.title || ''),
    }
  }
  if (raw.input && typeof raw.input === 'object') {
    if (raw.input.mode === 'veyra-key' || raw.input.mode === 'peasyo-key' || raw.input.mode === 'key') merged.input.mode = raw.input.mode
    if (Number.isInteger(Number(raw.input.keyVk))) merged.input.keyVk = Math.max(1, Math.min(254, Number(raw.input.keyVk)))
    if (typeof raw.input.autoArm === 'boolean') merged.input.autoArm = raw.input.autoArm
    if (typeof raw.input.peasyoBackground === 'boolean') merged.input.peasyoBackground = raw.input.peasyoBackground
  }
  if (raw.detection && typeof raw.detection === 'object') {
    for (const key of ['mode', 'strict', 'wholeList', 'ignoreCase', 'ocrLanguage', 'threshold', 'roi', 'template']) {
      if (raw.detection[key] !== undefined && raw.detection[key] !== null) merged.detection[key] = raw.detection[key]
    }
    if (typeof merged.detection.strict !== 'boolean') merged.detection.strict = false
    if (typeof merged.detection.wholeList !== 'boolean') merged.detection.wholeList = false
    if (Array.isArray(raw.detection.targets)) {
      const rows = raw.detection.targets
        .filter((row) => row && typeof row === 'object')
        .map((row) => ({ name: String(row.name ?? '').trim().slice(0, 100), effect: String(row.effect ?? '').trim().slice(0, 48) }))
      if (rows.length > 0) merged.detection.targets = rows
    } else if (typeof raw.detection.targetText === 'string') {
      const rows = migrateLegacyTargets(raw.detection.targetText)
      if (rows.length > 0) merged.detection.targets = rows
    }
    if (raw.detection.roi === null) merged.detection.roi = null
    if (raw.detection.template === null) merged.detection.template = null
    if (raw.detection.mode !== 'text' && raw.detection.mode !== 'image') merged.detection.mode = 'text'
    if (merged.detection.targets.some((row) => String(row.effect || '').trim())) merged.detection.wholeList = false
  }
  if (raw.timing && typeof raw.timing === 'object') {
    for (const key of ['settleMs', 'intervalMs', 'pressHoldMs', 'maxAttempts', 'timeoutMinutes']) {
      if (raw.timing[key] !== undefined && Number.isFinite(Number(raw.timing[key]))) merged.timing[key] = Number(raw.timing[key])
    }
  }
  if (raw.window && typeof raw.window === 'object') {
    try {
      const hasWidth = raw.window.width !== undefined && raw.window.width !== null && raw.window.width !== ''
      const hasHeight = raw.window.height !== undefined && raw.window.height !== null && raw.window.height !== ''
      if (hasWidth || hasHeight) merged.window = normalizeWindowSize(raw.window.width, raw.window.height)
    } catch { /* keep the 1920x1080 default for damaged settings */ }
  }
  return merged
}

export class AutopilotService {
  constructor(options = {}) {
    this.pluginDir = options.pluginDir
    this.dataDir = options.dataDir
    this.helperPath = options.helperPath || path.join(this.pluginDir, 'bin', 'win-x64-v2', 'Ps5LoopHelper.exe')
    // Optional override used by tests; defaults to %APPDATA%\peasyo4desk\config.json.
    this.peasyoConfigPath = options.peasyoConfigPath || null
    this.paths = {
      settings: path.join(this.dataDir, 'settings.json'),
      previewDir: path.join(this.dataDir, 'previews'),
      preview: path.join(this.dataDir, 'previews', 'preview.png'),
      previewMeta: path.join(this.dataDir, 'previews', 'meta.json'),
      templateDir: path.join(this.dataDir, 'templates'),
      template: path.join(this.dataDir, 'templates', 'target.png'),
      runsDir: path.join(this.dataDir, 'runs'),
      latest: path.join(this.dataDir, 'runs', 'latest.png'),
      armCheck: path.join(this.dataDir, 'runs', 'arm-check.png'),
    }
    for (const dir of [this.dataDir, this.paths.previewDir, this.paths.templateDir, this.paths.runsDir]) fs.mkdirSync(dir, { recursive: true })
    this.logSink = options.log || (() => {})
    this.helper = new HelperClient(this.helperPath, { log: (level, message) => this.logSink(level, message) })
    this.settings = this.#loadSettings()
    this.previewMeta = this.#loadPreviewMeta()
    if (!this.settings.detection.template || !fs.existsSync(this.paths.template)) this.settings.detection.template = null
    this.logs = []
    this.logSeq = 0
    this.latestShotSeq = 0
    this.currentRun = null
    this.state = this.#freshState()
    // Short-lived cache for PeaSyo's local WebSocket listener check; getState
    // polls every second and enumerating listening TCP ports is cheap, but the
    // cache keeps the helper traffic tidy.
    this.peasyoSessionCache = null
  }

  #loadSettings() {
    return mergeLoadedSettings(safeReadJson(this.paths.settings))
  }

  #loadPreviewMeta() {
    const meta = safeReadJson(this.paths.previewMeta)
    if (!meta || !meta.id || !fs.existsSync(this.paths.preview)) return null
    return { id: String(meta.id), width: Number(meta.width) || 0, height: Number(meta.height) || 0, capturedAt: String(meta.capturedAt || '') }
  }

  #saveSettings() {
    fs.mkdirSync(this.dataDir, { recursive: true })
    const tmp = `${this.paths.settings}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(this.settings, null, 2), 'utf8')
    fs.renameSync(tmp, this.paths.settings)
  }

  #savePreviewMeta() {
    const tmp = `${this.paths.previewMeta}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(this.previewMeta, null, 2), 'utf8')
    fs.renameSync(tmp, this.paths.previewMeta)
  }

  #freshState() {
    return {
      status: 'idle', reason: null, message: '尚未开始', runId: null, startedAt: null, finishedAt: null,
      attempts: 0, maxAttempts: 0, timeoutMinutes: 0, deadlineAt: null, nextAttemptAt: null,
      latestShot: null, lastAttempt: null, lastTest: null, input: null, targetState: null,
      software: null, layout: null, veyra: null, peasyo: null,
      helperError: null, stopping: false, settingsDirtyHint: null,
    }
  }

  #isBusy() {
    return ['starting', 'running', 'stopping'].includes(this.state.status)
  }

  #assertNotBusy() {
    if (this.#isBusy()) throw new ServiceError('busy', '自动运行正在进行，请先停止后再操作', 409)
  }

  #trace(level, text) {
    try { this.logSink(level, text) } catch { }
  }

  #appendLog(level, text) {
    const entry = { id: ++this.logSeq, time: nowIso(), level, text }
    this.logs.push(entry)
    if (this.logs.length > 240) this.logs.splice(0, this.logs.length - 240)
    this.#trace(level, text)
    return entry
  }

  #errorPayload(error) {
    if (error instanceof ServiceError) return error
    if (error?.name === 'HelperError') return new ServiceError(error.code || 'helper_error', error.message || '辅助程序执行失败', 500)
    return new ServiceError('internal_error', error?.message || '发生未知错误', 500)
  }

  getStatusLine() {
    return {
      status: this.state.status,
      message: this.state.message,
      runId: this.state.runId,
      attempts: this.state.attempts,
    }
  }

  async getState() {
    let targetState = null
    let helperError = null
    let veyra = null
    let peasyo = null
    const software = this.settings.target ? detectSoftware(this.settings.target.processName) : null
    if (this.settings.target) {
      try {
        targetState = await this.helper.call('state', { hwnd: this.settings.target.hwnd }, 6000)
      } catch (error) {
        helperError = error?.message || String(error)
      }
      if (software === 'veyra') {
        try {
          veyra = await this.getVeyraReadiness(this.settings.target)
        } catch (error) {
          veyra = { applicable: true, ready: false, error: error?.message || String(error) }
        }
      }
      if (software === 'peasyo') {
        try {
          peasyo = await this.getPeasyoState(this.settings.target)
        } catch (error) {
          peasyo = { applicable: true, ready: false, reason: 'check_failed', error: error?.message || String(error) }
        }
      }
    }
    const state = clone(this.state)
    state.targetState = targetState
    state.helperError = helperError
    state.software = software
    state.layout = this.#activeLayout().name
    state.veyra = veyra
    state.peasyo = peasyo
    state.logs = clone(this.logs.slice(-80))
    state.settings = clone(this.settings)
    state.preview = clone(this.previewMeta)
    state.template = clone(this.settings.detection.template)
    return state
  }

  async listWindows() {
    let windows
    try {
      const result = await this.helper.call('windows', {}, 10000)
      windows = Array.isArray(result.windows) ? result.windows : []
    } catch (error) {
      throw this.#errorPayload(error)
    }
    let veyra = null
    let peasyo = null
    const veyraWindow = windows.find((w) => w.isVeyra)
    if (veyraWindow) veyra = await this.getVeyraReadiness(veyraWindow)
    const peasyoWindow = windows.find((w) => w.isPeaSyo || detectSoftware(w.processName) === 'peasyo')
    if (peasyoWindow) peasyo = await this.getPeasyoState(peasyoWindow)
    return { windows, veyra, peasyo }
  }

  async getVeyraReadiness(target) {
    if (!target || !/^veyra(_qml_ui)?$/i.test(String(target.processName || ''))) {
      return { applicable: false, ready: false, reason: 'not_veyra' }
    }
    const candidates = []
    if (target.processPath) {
      const appDir = path.dirname(String(target.processPath))
      candidates.push(path.join(path.dirname(appDir), 'runtime_local', 'user-data-2.0.0', 'ps5-keyboard-map.v1.json'))
      candidates.push(path.join(appDir, 'runtime_local', 'user-data-2.0.0', 'ps5-keyboard-map.v1.json'))
    }
    if (process.env.LOCALAPPDATA) {
      candidates.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'Veyra (NVIDIA)', 'runtime_local', 'user-data-2.0.0', 'ps5-keyboard-map.v1.json'))
    }
    const configPath = candidates.find((candidate) => fs.existsSync(candidate)) || null
    if (!configPath) return { applicable: true, ready: false, reason: 'config_not_found', enabled: false }
    const config = safeReadJson(configPath)
    if (!config) return { applicable: true, ready: false, reason: 'config_unreadable', configPath, enabled: false }
    const binding = Number(config.bindings?.[VEYRA_CROSS_ACTION] ?? 0) | 0
    const vk = binding & 0x1ff
    const modifiers = (binding >> 9) & 7
    const enabled = config.enabled === true
    return {
      applicable: true, ready: enabled && vk > 0, enabled, vk, modifiers,
      keyLabel: vk > 0 ? bindingLabel(binding) : '', configPath,
      profile: config.profile || '', reason: !enabled ? 'keyboard_mode_off' : vk <= 0 ? 'cross_unbound' : 'ready',
    }
  }

  #loadPeasyoConfig() {
    return loadPeasyoConfig(this.peasyoConfigPath || null)
  }

  /**
   * PeaSyo4Desk maps keyboard keys to PlayStation buttons in
   * settings.input_mousekeyboard_maping; PlayStation Cross (×) is the action "A".
   * The stream page reads the latest mapping live, so re-reading config.json on
   * every check picks up changes made in PeaSyo's settings without a restart.
   */
  getPeasyoReadiness(target) {
    if (detectSoftware(target?.processName) !== 'peasyo') {
      return { applicable: false, ready: false, reason: 'not_peasyo' }
    }
    const loaded = this.#loadPeasyoConfig()
    const base = {
      applicable: true, ready: false, enabled: false, action: PEASYO_CROSS_ACTION,
      configPath: loaded.configPath || null, resolution: null, keys: [], usableKeys: [],
      vk: 0, modifiers: 0, keyLabel: '',
    }
    if (!loaded.config) return { ...base, reason: loaded.reason || 'config_not_found' }
    const resolution = Number(loaded.config.settings?.resolution) || null
    const mapping = resolvePeasyoMapping(loaded.config)
    if (!mapping.vk) return { ...base, resolution, keys: mapping.keys, reason: 'cross_unbound' }
    return {
      ...base, ready: true, enabled: true, resolution, reason: 'ready',
      keys: mapping.keys, usableKeys: mapping.usableKeys, key: mapping.chosenKey,
      vk: mapping.vk, keyLabel: vkLabel(mapping.vk),
    }
  }

  async #peasyoSessionInfo(force = false) {
    const now = Date.now()
    if (!force && this.peasyoSessionCache && now - this.peasyoSessionCache.at < 1500) {
      return this.peasyoSessionCache.value
    }
    let value
    try {
      const result = await this.helper.call('peasyoInfo', {}, 4000)
      value = {
        available: result?.available === true,
        sessions: Array.isArray(result?.sessions) ? result.sessions : [],
      }
    } catch (error) {
      value = { available: false, sessions: [], error: error?.message || String(error) }
    }
    this.peasyoSessionCache = { at: now, value }
    return value
  }

  /**
   * Readiness for the current PeaSyo transport. The keyboard-mapping data is
   * always included so the panel can switch between the background WebSocket
   * mode and the foreground keyboard fallback without waiting for a settings
   * round-trip. In background mode `ready` means an active PeaSyo stream
   * session (its local WebSocket listener) was detected.
   */
  async getPeasyoState(target) {
    const keyboard = this.getPeasyoReadiness(target)
    const background = this.settings.input.peasyoBackground !== false
    const session = await this.#peasyoSessionInfo()
    const base = { ...keyboard, keyboard, session }
    if (background) {
      return {
        ...base,
        transport: 'ws',
        background: true,
        enabled: session.available === true,
        ready: session.available === true,
        reason: session.available === true ? 'ready' : 'session_missing',
      }
    }
    return { ...base, transport: 'key', background: false }
  }

  /**
   * Detection layout for the current target. Veyra and PeaSyo each keep their
   * own normalized layout; the choice depends only on the software, never on the
   * stream resolution or window size.
   */
  #activeLayout() {
    return layoutForTarget(this.settings.target)
  }

  async selectTarget(hwnd) {
    this.#assertNotBusy()
    const wanted = String(hwnd ?? '')
    if (!wanted) throw new ServiceError('target_required', '请先选择目标窗口')
    const { windows } = await this.listWindows()
    const win = windows.find((item) => String(item.hwnd) === wanted)
    if (!win) throw new ServiceError('window_missing', '没有找到所选窗口，它可能已经关闭；请刷新进程列表', 404)
    const same = this.settings.target && String(this.settings.target.hwnd) === String(win.hwnd) && Number(this.settings.target.pid) === Number(win.pid)
    const nextTarget = {
      hwnd: String(win.hwnd), pid: Number(win.pid), processName: String(win.processName || ''),
      processPath: String(win.processPath || ''), title: String(win.title || ''),
    }
    this.settings.target = nextTarget
    // Auto-select the matching injection scheme; an explicit direct-key mode is kept.
    const software = detectSoftware(nextTarget.processName)
    if (this.settings.input.mode !== 'key') {
      const autoMode = software === 'peasyo' ? 'peasyo-key' : software === 'veyra' ? 'veyra-key' : this.settings.input.mode
      if (autoMode !== this.settings.input.mode) {
        this.#appendLog('info', `已按目标软件切换按键方案：${autoMode}`)
        this.settings.input.mode = autoMode
      }
    }
    if (!same) {
      this.state = this.#freshState()
      this.settings.detection.roi = null
      this.settings.detection.template = null
      if (this.settings.detection.mode === 'image') this.settings.detection.mode = 'text'
      safeDelete(this.paths.template)
      safeDelete(this.paths.preview)
      safeDelete(this.paths.previewMeta)
      this.previewMeta = null
      this.#saveSettings()
      this.#appendLog('info', `已选择目标窗口：${nextTarget.processName} · ${nextTarget.title}`)
    } else {
      this.#saveSettings()
    }
    return await this.getState()
  }

  validateAndMergeSettings(patch) {
    if (!patch || typeof patch !== 'object') throw new ServiceError('invalid_settings', '设置内容无效')
    const next = clone(this.settings)
    if (patch.input !== undefined) {
      if (typeof patch.input !== 'object' || patch.input === null) throw new ServiceError('invalid_settings', '按键设置无效')
      if (patch.input.mode !== undefined) {
        if (patch.input.mode !== 'veyra-key' && patch.input.mode !== 'peasyo-key' && patch.input.mode !== 'key') throw new ServiceError('invalid_settings', '按键模式无效')
        next.input.mode = patch.input.mode
      }
      if (patch.input.keyVk !== undefined) next.input.keyVk = Math.round(normalizeNumber(patch.input.keyVk, next.input.keyVk, 1, 254, '虚拟键码'))
      if (patch.input.autoArm !== undefined) next.input.autoArm = Boolean(patch.input.autoArm)
      if (patch.input.peasyoBackground !== undefined) next.input.peasyoBackground = Boolean(patch.input.peasyoBackground)
    }
    if (patch.detection !== undefined) {
      if (typeof patch.detection !== 'object' || patch.detection === null) throw new ServiceError('invalid_settings', '检测设置无效')
      const d = patch.detection
      if (d.mode !== undefined) {
        if (d.mode !== 'text' && d.mode !== 'image') throw new ServiceError('invalid_settings', '检测模式无效')
        next.detection.mode = d.mode
      }
      const rawTargets = d.targets !== undefined ? d.targets : typeof d.targetText === 'string' ? migrateLegacyTargets(d.targetText) : undefined
      if (rawTargets !== undefined) {
        if (!Array.isArray(rawTargets)) throw new ServiceError('invalid_settings', '目标词条必须是逐行设置的对象数组')
        if (rawTargets.length > 12) throw new ServiceError('invalid_settings', '最多设置 12 行目标词条')
        const targets = []
        for (let index = 0; index < rawTargets.length; index++) {
          const row = rawTargets[index]
          if (!row || typeof row !== 'object') throw new ServiceError('invalid_settings', `第 ${index + 1} 行目标词条格式无效`)
          const name = String(row.name ?? '').trim()
          const effect = String(row.effect ?? '').trim()
          if (name.length > 80) throw new ServiceError('invalid_settings', `第 ${index + 1} 行词条名称不能超过 80 个字符`)
          if (effect.length > 48) throw new ServiceError('invalid_settings', `第 ${index + 1} 行效果不能超过 48 个字符`)
          if (!name && effect) throw new ServiceError('target_name_required', `第 ${index + 1} 行填写了效果，请同时填写词条名称`)
          targets.push({ name, effect })
        }
        next.detection.targets = targets.length > 0 ? targets : [{ name: '', effect: '' }]
      }
      if (d.strict !== undefined) next.detection.strict = Boolean(d.strict)
      if (d.wholeList !== undefined) next.detection.wholeList = Boolean(d.wholeList)
      if (next.detection.targets.some((row) => String(row.effect || '').trim())) next.detection.wholeList = false
      if (d.ignoreCase !== undefined) next.detection.ignoreCase = Boolean(d.ignoreCase)
      if (d.ocrLanguage !== undefined) {
        if (!['zh-Hans-CN', 'en-US'].includes(d.ocrLanguage)) throw new ServiceError('invalid_settings', 'OCR 语言仅支持简体中文或英文')
        next.detection.ocrLanguage = d.ocrLanguage
      }
      if (d.threshold !== undefined) next.detection.threshold = normalizeNumber(d.threshold, next.detection.threshold, 0.3, 0.99, '图片相似度阈值')
      if (d.roi !== undefined) next.detection.roi = normalizeRoi(d.roi)
      // template is owned by the template endpoints; ignore any value the client sends
    }
    if (patch.timing !== undefined) {
      if (typeof patch.timing !== 'object' || patch.timing === null) throw new ServiceError('invalid_settings', '循环设置无效')
      const t = patch.timing
      if (t.settleMs !== undefined) next.timing.settleMs = Math.round(normalizeNumber(t.settleMs, next.timing.settleMs, 200, 20000, '按键后等待时间'))
      if (t.intervalMs !== undefined) next.timing.intervalMs = Math.round(normalizeNumber(t.intervalMs, next.timing.intervalMs, 0, 5000, '尝试间隔'))
      if (t.pressHoldMs !== undefined) next.timing.pressHoldMs = Math.round(normalizeNumber(t.pressHoldMs, next.timing.pressHoldMs, 10, 500, '按键按下时长'))
      if (t.maxAttempts !== undefined) next.timing.maxAttempts = Math.round(normalizeNumber(t.maxAttempts, next.timing.maxAttempts, 0, 1000000, '最大尝试次数'))
      if (t.timeoutMinutes !== undefined) next.timing.timeoutMinutes = Math.round(normalizeNumber(t.timeoutMinutes, next.timing.timeoutMinutes, 1, 1440, '最长运行分钟数'))
    }
    if (patch.window !== undefined) {
      if (typeof patch.window !== 'object' || patch.window === null) throw new ServiceError('invalid_settings', '窗口尺寸设置无效')
      // Always normalize to 16:9: width wins when both are provided, height derives it otherwise.
      next.window = normalizeWindowSize(patch.window.width, patch.window.height)
    }
    this.settings = next
    this.#saveSettings()
    return this.settings
  }

  async updateSettings(patch) {
    this.#assertNotBusy()
    this.validateAndMergeSettings(patch)
    if (['completed', 'stopped', 'error'].includes(this.state.status)) {
      this.state.status = 'idle'
      this.state.reason = null
      this.state.message = '设置已更新'
      this.state.stopping = false
    }
    return await this.getState()
  }

  #validateDetection(requireTemplate = true) {
    const d = this.settings.detection
    let targets = []
    if (d.mode === 'text') {
      const rows = Array.isArray(d.targets) ? d.targets : []
      if (rows.some((row) => row && !String(row.name ?? '').trim() && String(row.effect ?? '').trim())) {
        throw new ServiceError('target_name_required', '有目标行只填了效果、没有填词条名称，请补全词条名称')
      }
      targets = rows
        .map((row) => ({ name: String(row?.name ?? '').trim(), effect: String(row?.effect ?? '').trim() }))
        .filter((row) => row.name.length > 0)
      if (targets.length === 0) throw new ServiceError('target_content_missing', '请至少填写一条目标词条：分别填写词条名称和效果')
    } else if (d.mode === 'image') {
      if (requireTemplate && !d.template) throw new ServiceError('target_image_missing', '请先在预览中框选并保存目标图片')
      if (d.template && !fs.existsSync(this.paths.template)) throw new ServiceError('target_image_missing', '目标图片文件已丢失，请重新框选')
      if (d.template && d.roi) {
        const tw = Number(d.template.width) / Math.max(1, Number(d.template.refWidth))
        const th = Number(d.template.height) / Math.max(1, Number(d.template.refHeight))
        if (tw > d.roi[2] + 0.002 || th > d.roi[3] + 0.002) {
          throw new ServiceError('roi_too_small', '目标图片比检测区域更大；请扩大检测区域或清除检测区域')
        }
      }
    } else {
      throw new ServiceError('invalid_settings', '检测模式无效')
    }
    return { targets }
  }

  /**
   * Pick the injection scheme for the current target. Unless the user explicitly
   * chose direct keyboard mode, the scheme follows the selected software:
   * Veyra → Veyra keyboard/mouse takeover, PeaSyo → PeaSyo's keyboard mapping.
   */
  #effectiveInputMode() {
    const input = this.settings.input
    if (input.mode === 'key') return 'key'
    const software = detectSoftware(this.settings.target?.processName)
    if (software === 'peasyo') return input.peasyoBackground !== false ? 'peasyo-ws' : 'peasyo-key'
    if (software === 'veyra') return 'veyra-key'
    if (input.mode === 'peasyo-key') throw new ServiceError('not_peasyo', '当前选择的不是 PeaSyo 窗口；请选择 Veyra 或 PeaSyo 窗口')
    throw new ServiceError('not_veyra', '当前选择的不是 Veyra 或 PeaSyo 窗口；请选择其中一个，或把按键方式改为“直接键盘按键”')
  }

  #validateInputForStart() {
    const input = this.settings.input
    const mode = this.#effectiveInputMode()
    if (mode === 'key') {
      if (input.keyVk < 1 || input.keyVk > 254) throw new ServiceError('invalid_settings', '虚拟键码无效')
      return { mode, vk: input.keyVk, modifiers: 0, veyra: false, peasyo: false, keyLabel: vkLabel(input.keyVk) }
    }
    return { mode }
  }

  #roiForHelper() {
    return this.settings.detection.roi ? this.settings.detection.roi.map((value) => String(value)).join(',') : undefined
  }

  #templateArgs() {
    const t = this.settings.detection.template
    return {
      template: this.paths.template,
      threshold: this.settings.detection.threshold,
      refWidth: t?.refWidth || 0,
      refHeight: t?.refHeight || 0,
      roi: this.#roiForHelper(),
    }
  }

  /**
   * Force the target window's client area to the configured 16:9 size before
   * any capture. Both Veyra and PeaSyo go through this path, so the normalized
   * detection layouts are stable regardless of how the user left the window.
   */
  async #ensureWindow16x9(hwnd, timeout = 8000) {
    const software = detectSoftware(this.settings.target?.processName)
    if (software !== 'veyra' && software !== 'peasyo') return null
    const width = Number(this.settings.window?.width) || 1920
    const height = Number(this.settings.window?.height) || 1080
    let result
    try {
      result = await this.helper.call('ensureAspect', { hwnd, ratio: '16:9', clientWidth: width, clientHeight: height }, timeout)
    } catch (error) {
      const err = this.#errorPayload(error)
      if (err.code === 'window_minimized') {
        throw new ServiceError('window_minimized', '目标窗口已最小化，无法调整尺寸和读取画面；请恢复窗口后重试（可被其他窗口遮挡，但不要最小化）。', 400)
      }
      throw new ServiceError('window_resize_failed', `无法把目标窗口客户区调整为 16:9（${width}×${height}）：${err.message}`, 400)
    }
    const after = result?.after
    if (result?.resized) {
      this.#appendLog('info', `已将 ${this.settings.target.processName} 窗口客户区调整为 16:9（${after?.clientW ?? width}×${after?.clientH ?? height}）`)
    } else if (after && (Math.abs(Number(after.aspect) - 16 / 9) > 0.01
      || Math.abs(Number(after.clientW) - width) > 2 || Math.abs(Number(after.clientH) - height) > 2)) {
      this.#appendLog('warn', `目标窗口客户区为 ${after.clientW}×${after.clientH}（请求 ${width}×${height}），可能受屏幕可用区域限制`)
    }
    return result
  }

  async #captureInto(filePath) {
    const hwnd = this.settings.target?.hwnd
    if (!hwnd) throw new ServiceError('target_required', '请先选择目标窗口')
    try {
      await this.#ensureWindow16x9(hwnd)
      const args = { hwnd, out: filePath }
      // PeaSyo's window has a title bar; capture only the 16:9 client frame.
      if (detectSoftware(this.settings.target?.processName) === 'peasyo') args.client = true
      return await this.helper.call('capture', args, 12000)
    } catch (error) {
      throw error instanceof ServiceError ? error : this.#errorPayload(error)
    }
  }

  async capturePreview() {
    this.#assertNotBusy()
    if (!this.settings.target) throw new ServiceError('target_required', '请先选择目标窗口')
    const shot = await this.#captureInto(this.paths.preview)
    this.previewMeta = { id: crypto.randomUUID(), width: Number(shot.width), height: Number(shot.height), capturedAt: nowIso(), elapsedMs: Number(shot.elapsedMs) || 0 }
    this.#savePreviewMeta()
    this.#appendLog('info', `已抓取 ${this.settings.target.processName} 的预览画面（${shot.width}×${shot.height}）`)
    return await this.getState()
  }

  async setTargetFromPreview(previewId, roiInput) {
    this.#assertNotBusy()
    if (!this.settings.target) throw new ServiceError('target_required', '请先选择目标窗口')
    if (!this.previewMeta || !previewId || this.previewMeta.id !== previewId || !fs.existsSync(this.paths.preview)) {
      throw new ServiceError('preview_stale', '预览已过期，请先重新抓取目标窗口画面', 409)
    }
    const roi = normalizeRoi(roiInput)
    if (!roi) throw new ServiceError('crop_required', '请先在预览图上拖拽框选目标图片')
    const w = Math.round(roi[2] * this.previewMeta.width), h = Math.round(roi[3] * this.previewMeta.height)
    if (w < 8 || h < 8) throw new ServiceError('crop_too_small', '框选区域太小，请框选更大的目标内容')
    const tmp = `${this.paths.template}.${process.pid}.new.png`
    let result
    try {
      result = await this.helper.call('crop', { src: this.paths.preview, out: tmp, roi: roi.join(',') }, 12000)
      fs.renameSync(tmp, this.paths.template)
    } catch (error) {
      safeDelete(tmp)
      throw this.#errorPayload(error)
    }
    const d = this.settings.detection
    d.mode = 'image'
    d.template = {
      refWidth: this.previewMeta.width, refHeight: this.previewMeta.height,
      width: Number(result.width), height: Number(result.height),
      version: crypto.randomUUID(), createdAt: nowIso(),
    }
    if (d.roi) {
      const contains = roi[0] >= d.roi[0] - 0.001 && roi[1] >= d.roi[1] - 0.001 && roi[0] + roi[2] <= d.roi[0] + d.roi[2] + 0.001 && roi[1] + roi[3] <= d.roi[1] + d.roi[3] + 0.001
      if (!contains) {
        d.roi = null
        this.#appendLog('info', '目标图片不在原检测区域内，已自动清除检测区域')
      }
    }
    this.#saveSettings()
    this.#appendLog('success', `已保存目标图片（${result.width}×${result.height}），检测方式已切换为图片匹配`)
    return await this.getState()
  }

  async clearTemplate() {
    this.#assertNotBusy()
    safeDelete(this.paths.template)
    safeDelete(`${this.paths.template}.${process.pid}.new.png`)
    this.settings.detection.template = null
    if (this.settings.detection.mode === 'image') this.settings.detection.mode = 'text'
    this.#saveSettings()
    this.#appendLog('info', '已清除目标图片')
    return await this.getState()
  }

  #pickRecoveredEffect(lines, ignoreCase, row, width, height, layout = CANDIDATE_LAYOUTS.veyra) {
    for (const line of lines || []) {
      const raw = String(line?.text || '').trim()
      if (!raw) continue
      const normalized = normalizeEffectText(raw, ignoreCase)
      if (!/^[+-]?(?:\d+(?:\.\d+)?%?|[a-ds]{1,2}[+-]?)$/iu.test(normalized)) continue
      const bounds = Array.isArray(line.bounds) ? line.bounds.map(Number) : null
      if (bounds && bounds.length === 4 && bounds.every(Number.isFinite)) {
        const centerY = bounds[1] + bounds[3] / 2
        if (bounds[0] / width < Number(layout?.effectX || 0.82)) continue
        // The recovered effect must sit just below this row's name, not in a
        // neighbouring row.
        if (centerY - row.centerY < height * 0.015 || centerY - row.centerY > height * 0.095) continue
      }
      return raw.replace(/\s+/gu, '')
    }
    return null
  }

  /**
   * The whole-list OCR occasionally drops a short right-aligned effect (for
   * example "B-" or "6"). Re-read only the rows whose effect is missing:
   * padded full-row passes (English first, then Chinese), followed by a
   * contrast-enhanced 2x effect-column pass for numeric percentages.
   */
  async #recoverMissingEffects(shotPath, res, rows, ignoreCase, layout = CANDIDATE_LAYOUTS.veyra) {
    const width = Number(res.imageWidth) || 1600, height = Number(res.imageHeight) || 900
    const unit = height / 900
    for (const row of rows) {
      if (row.effectNorms.length > 0) continue
      const top = Number(row.topY), bottom = Number(row.bottomY)
      if (!Number.isFinite(top) || !Number.isFinite(bottom)) continue
      let effectText = null
      const y0 = Math.max(0.30 * height, top - 25 * unit)
      const y1 = Math.min(0.92 * height, bottom + 70 * unit)
      if (y1 - y0 > 10) {
        // Start at the name column, not the whole right half: including the
        // left part of the list makes the recognizer lose short grades like "B-".
        const roi = [layout.x0, y0 / height, layout.x1 - layout.x0, (y1 - y0) / height].map((value) => value.toFixed(5)).join(',')
        for (const lang of ['en-US', 'zh-Hans-CN']) {
          try {
            const band = await this.helper.call('ocr', { image: shotPath, lang, roi, pad: 40 }, 15000)
            effectText = this.#pickRecoveredEffect(band.lines, ignoreCase, row, width, height, layout)
          } catch { }
          if (effectText) break
        }
      }
      if (!effectText) {
        const ey0 = Math.max(0.30 * height, top + 20 * unit)
        const ey1 = Math.min(0.92 * height, bottom + 65 * unit)
        if (ey1 - ey0 > 8) {
          const roi = [layout.effectX0, ey0 / height, layout.x1 - layout.effectX0, (ey1 - ey0) / height].map((value) => value.toFixed(5)).join(',')
          try {
            const band = await this.helper.call('ocr', {
              image: shotPath, lang: 'en-US', roi, pad: 40, scale: 2, grayscale: true, contrast: true,
            }, 15000)
            effectText = this.#pickRecoveredEffect(band.lines, ignoreCase, row, width, height, layout)
          } catch { }
        }
      }
      if (effectText) {
        const normalized = normalizeEffectText(effectText, ignoreCase)
        if (normalized) {
          row.effects.push({ text: effectText, centerY: row.centerY + 40, x: 0, y: 0, w: 0, h: 0 })
          row.effectNorms = [normalized]
          row.allNorm = [row.nameNorm, ...row.effectNorms].join('|')
          row.effectRecovered = true
        }
      }
    }
    return rows
  }

  async #detect(shotPath) {
    const d = this.settings.detection
    const { targets } = this.#validateDetection()
    if (d.mode === 'text') {
      // Whole-list OCR is only allowed when every target is a name-only term:
      // with effects configured, each row must keep its own effect box OCR.
      const scanMode = d.wholeList === true && targets.every((target) => !target.effect) ? 'whole-list' : 'per-row'
      const rows = []
      const layout = this.#activeLayout()
      try {
        if (scanMode === 'whole-list') {
          const top = layout.rows[0].y0
          const bottom = layout.rows[layout.rows.length - 1].y1
          const roi = [layout.x0, top, layout.x1 - layout.x0, bottom - top]
            .map((value) => value.toFixed(5)).join(',')
          const lang = d.ocrLanguage === 'en-US' ? 'en-US' : 'zh-Hans-CN'
          const wholeOcr = await this.helper.call('ocr', { image: shotPath, lang, roi, pad: 40 }, 15000)
          rows.push(...buildWholeListCandidateRows(
            wholeOcr.lines, Number(wholeOcr.imageWidth) || 1600, Number(wholeOcr.imageHeight) || 900, d.ignoreCase, layout,
          ))
        } else {
          // Recognize every candidate band independently. Each effect therefore
          // belongs to the row it was cropped from by construction; there is no
          // cross-row coordinate pairing to mis-assign values.
          for (let index = 0; index < layout.rows.length; index++) {
            const band = layout.rows[index]
            const height = band.y1 - band.y0
            // Separate fixed boxes for the name and the right-aligned effect.
            const nameRoi = [layout.x0, band.y0, layout.nameX1 - layout.x0, height].map((value) => value.toFixed(5)).join(',')
            const effectRoi = [layout.effectX0, band.y0, layout.x1 - layout.effectX0, height].map((value) => value.toFixed(5)).join(',')
            const rowRoi = [layout.x0, band.y0, layout.x1 - layout.x0, height].map((value) => value.toFixed(5)).join(',')
            const nameOcr = await this.helper.call('ocr', { image: shotPath, lang: 'zh-Hans-CN', roi: nameRoi, pad: 40 }, 15000)
            // The full row band gives the clearest read for numeric effects and
            // gives the recognizer text context; fall back to an effect-only box
            // if no effect value was found there.
            const zhRowOcr = await this.helper.call('ocr', { image: shotPath, lang: 'zh-Hans-CN', roi: rowRoi, pad: 40 }, 15000)
            const enRowOcr = await this.helper.call('ocr', { image: shotPath, lang: 'en-US', roi: rowRoi, pad: 40 }, 15000)
            let row = parseCandidateRowBoxes(nameOcr.lines, zhRowOcr.lines, enRowOcr.lines, d.ignoreCase, index + 1)
            if (row.effectNorms.length === 0) {
              const zhEffectOcr = await this.helper.call('ocr', { image: shotPath, lang: 'zh-Hans-CN', roi: effectRoi, pad: 40 }, 15000)
              const enEffectOcr = await this.helper.call('ocr', { image: shotPath, lang: 'en-US', roi: effectRoi, pad: 40 }, 15000)
              const withEffects = parseCandidateRowBoxes(nameOcr.lines, zhEffectOcr.lines, enEffectOcr.lines, d.ignoreCase, index + 1)
              if (withEffects.effectNorms.length > 0) row = withEffects
            }
            rows.push(row)
          }
        }
      } catch (error) {
        throw this.#errorPayload(error)
      }
      const result = matchCandidateRows(rows, targets, d.strict === true, d.ignoreCase)
      const matchedTerms = result.details.filter((item) => item.matched).map(formatTarget)
      const fallbackTerms = result.details.filter((item) => !item.matched && item.fallback).map(formatTarget)
      const mismatchTerms = result.details.filter((item) => !item.matched && item.typeMismatch).map(formatTarget)
      const effectUnrecognized = result.effectUnrecognized === true
      const effectTypeMismatch = result.effectTypeMismatch === true
      const recognized = rows.length > 0
        ? rows.map((row) => `${String(row.nameText).replace(/\s+/gu, ' ').trim()}${row.effects.length > 0 ? `  ${row.effects.map((item) => String(item.text).replace(/\s+/gu, ' ').trim()).join(' ')}` : ''}`).join('\n')
        : '（候补列表区域未识别到文字）'
      const summary = effectTypeMismatch
        ? `名称命中但效果类型不一致（疑似识别错误）：${mismatchTerms.join('、')}`
        : effectUnrecognized
          ? `名称命中但效果未识别：${fallbackTerms.join('、')}`
          : result.matched
            ? `命中：${matchedTerms.join('、')}${fallbackTerms.length > 0 ? `；另有名称命中但效果未识别：${fallbackTerms.join('、')}` : ''}${mismatchTerms.length > 0 ? `；另有名称命中但效果类型不一致：${mismatchTerms.join('、')}` : ''}`
            : `候补列表未命中：${targets.map(formatTarget).join('、')}`
      return {
        kind: 'text', scanMode, matched: result.matched, effectUnrecognized, effectTypeMismatch, reviewReason: result.reviewReason ?? null,
        hits: result.details, targets, rowsCount: rows.length,
        summary, recognized: recognized.slice(0, 1200), matchedTerms, fallbackTerms, mismatchTerms,
      }
    }
    let res
    try {
      res = await this.helper.call('match', { image: shotPath, ...this.#templateArgs() }, 25000)
    } catch (error) {
      throw this.#errorPayload(error)
    }
    if (res.reason === 'template_larger_than_search_region') {
      throw new ServiceError('roi_too_small', res.detail || '目标图片比检测区域更大，请扩大检测区域或清除检测区域')
    }
    if (res.reason === 'template_larger_than_image') {
      throw new ServiceError('template_larger_than_image', res.detail || '目标窗口尺寸变化过大，请重新抓取预览并框选目标图片')
    }
    const matched = res.matched === true
    const score = Number(res.score) || 0
    const summary = matched ? `相似度 ${(score * 100).toFixed(1)}%` : `最高相似度 ${(score * 100).toFixed(1)}%，低于阈值 ${(d.threshold * 100).toFixed(0)}%`
    return { kind: 'image', matched, score, threshold: d.threshold, summary, bounds: res.bounds || null, reason: res.reason || null }
  }

  async testDetection() {
    this.#assertNotBusy()
    if (!this.settings.target) throw new ServiceError('target_required', '请先选择目标窗口')
    this.#validateDetection()
    const shot = await this.#captureInto(this.paths.preview)
    this.previewMeta = { id: crypto.randomUUID(), width: Number(shot.width), height: Number(shot.height), capturedAt: nowIso(), elapsedMs: Number(shot.elapsedMs) || 0 }
    this.#savePreviewMeta()
    const started = Date.now()
    const result = await this.#detect(this.paths.preview)
    this.state.lastTest = {
      at: nowIso(), matched: result.matched, kind: result.kind, scanMode: result.scanMode ?? null, summary: result.summary,
      score: result.score ?? null, recognized: result.recognized ?? null, elapsedMs: Date.now() - started,
      effectUnrecognized: result.effectUnrecognized === true,
      effectTypeMismatch: result.effectTypeMismatch === true,
      reviewReason: result.reviewReason ?? null,
    }
    // A trial check supersedes any older run banner; the user is now inspecting
    // this frame, not the previous run's completion state.
    this.state.status = 'idle'
    this.state.reason = null
    this.state.message = '试检完成'
    this.state.runId = null
    this.state.startedAt = null
    this.state.finishedAt = null
    this.state.attempts = 0
    this.state.maxAttempts = 0
    this.state.timeoutMinutes = 0
    this.state.deadlineAt = null
    this.state.nextAttemptAt = null
    this.state.stopping = false
    this.state.input = null
    this.state.latestShot = null
    this.state.lastAttempt = null
    const testLabel = result.effectTypeMismatch ? '名称命中但效果类型不一致（保底）' : result.effectUnrecognized ? '名称命中但效果未识别（保底）' : result.matched ? '命中' : '未命中'
    const scanLabel = result.scanMode === 'whole-list' ? '整列检测' : result.scanMode === 'per-row' ? '逐行检测' : ''
    this.#appendLog(result.effectUnrecognized || result.effectTypeMismatch ? 'warn' : result.matched ? 'success' : 'info', `试检${scanLabel ? `（${scanLabel}）` : ''}${testLabel}：${result.summary}（${Date.now() - started} ms，不按键）`)
    return { state: await this.getState(), detection: clone(result) }
  }

  async #prepareInput(runCtx) {
    const input = this.#validateInputForStart()
    const target = this.settings.target
    const hwnd = target.hwnd
    const signal = runCtx.controller.signal
    const mode = input.mode
    try {
      if (mode === 'peasyo-ws') {
        // PeaSyo's own stream page talks to its main process over a loopback
        // WebSocket (ws://127.0.0.1:<session-port>/stream). That protocol accepts
        // controller buttons directly, so the window does not need focus and
        // the keyboard mapping is not involved. Probe it before resizing so a
        // stopped stream is reported immediately instead of pressing into a void.
        let probe
        try {
          probe = await this.helper.call('peasyoProbe', {}, 8000)
        } catch (error) {
          const err = this.#errorPayload(error)
          throw new ServiceError('peasyo_session_missing', `无法确认 PeaSyo 的后台串流会话：${err.message}。请先在 PeaSyo 开始串流；或在高级设置关闭“PeaSyo 后台模式”改用前台键盘映射。`, 400)
        }
        if (!probe?.ready) {
          throw new ServiceError('peasyo_session_missing', '没有检测到 PeaSyo 的活动串流会话。请先在 PeaSyo 开始串流并确认游戏画面已显示；或在高级设置关闭“PeaSyo 后台模式”改用前台键盘映射。', 400)
        }
        // Both Veyra and PeaSyo must be forced to the configured 16:9 size before
        // any input or capture, so the normalized detection layout stays valid.
        await this.#ensureWindow16x9(hwnd)
        if (signal.aborted) throw new ServiceError('cancelled', '已取消', 409)
        const resolved = {
          mode: 'peasyo-ws', vk: 0, modifiers: 0, veyra: false, peasyo: true, armed: false, background: true,
          keyLabel: 'Cross（后台 WS）', autoArm: false,
          port: Number(probe.port) || null, pid: Number(probe.pid) || null,
        }
        this.state.input = { mode: 'peasyo-ws', keyLabel: resolved.keyLabel, vk: 0, background: true }
        this.#appendLog('info', `PeaSyo 后台模式就绪（本地 WebSocket${resolved.port ? `，端口 ${resolved.port}` : ''}）；不会切前台或接管键鼠，目标窗口可被其他窗口遮挡`)
        return resolved
      }
      // Both Veyra and PeaSyo must be forced to the configured 16:9 size before
      // any input or capture, so the normalized detection layout stays valid.
      await this.#ensureWindow16x9(hwnd)
      if (mode === 'key') {
        await this.helper.call('activate', { hwnd }, 12000)
        await sleep(350, signal)
        if (signal.aborted) throw new ServiceError('cancelled', '已取消', 409)
        const info = { mode: 'key', vk: input.vk, modifiers: input.modifiers, veyra: false, peasyo: false, armed: false, keyLabel: input.keyLabel, autoArm: false }
        this.state.input = { mode: 'key', keyLabel: input.keyLabel, vk: input.vk }
        this.#appendLog('info', `已把 ${target.processName} 切到前台；将发送按键 ${input.keyLabel}`)
        return info
      }
      if (mode === 'peasyo-key') {
        // PeaSyo exposes no "takeover" mode: its stream page maps keys to
        // controller buttons continuously while the window is focused. We only
        // need to resolve which key currently maps to Cross (action "A") and
        // bring the window to the foreground; there is nothing to release at the end.
        const readiness = this.getPeasyoReadiness(target)
        if (!readiness.ready) {
          const detail = readiness.reason === 'config_not_found'
            ? '没有找到 PeaSyo 的配置文件（%APPDATA%\\peasyo4desk\\config.json），无法确认 × 对应的键盘按键。请确认 PeaSyo 已正常启动并完成过设置。'
            : readiness.reason === 'config_unreadable'
              ? 'PeaSyo 的配置文件无法解析，无法确认 × 对应的键盘按键。请在 PeaSyo 设置里重新绑定一次按键。'
              : readiness.reason === 'cross_unbound'
                ? 'PeaSyo 的键盘映射里没有可用的按键绑定到手柄 ×（Cross，PeaSyo 设置里显示为 A/Cross）。请在 PeaSyo 设置 → 键盘映射里给 Cross 绑定一个键（例如 K）。'
                : 'PeaSyo 的键盘映射当前不可用。'
          throw new ServiceError('peasyo_not_ready', detail, 400)
        }
        await this.helper.call('activate', { hwnd }, 12000)
        // Give the Electron renderer a moment after focus changes so the first
        // mapped key is not swallowed by window activation.
        await sleep(450, signal)
        if (signal.aborted) throw new ServiceError('cancelled', '已取消', 409)
        const resolved = {
          mode: 'peasyo-key', vk: readiness.vk, modifiers: 0, veyra: false, peasyo: true, armed: false,
          keyLabel: readiness.keyLabel, autoArm: false, peasyoKey: readiness.key,
        }
        this.state.input = { mode: 'peasyo-key', keyLabel: readiness.keyLabel, vk: readiness.vk }
        this.#appendLog('info', `已把 ${target.processName} 切到前台；将发送 ${resolved.keyLabel}（PeaSyo 键盘映射 ×，Cross/A）`)
        return resolved
      }
      const readiness = await this.getVeyraReadiness(target)
      if (!readiness.ready) {
        const detail = readiness.reason === 'keyboard_mode_off'
          ? 'Veyra 的键盘鼠标模拟尚未启用。请在 Veyra 打开手柄面板（Ctrl+Alt+F1）→ 方式 → 键盘鼠标，选择后点击“开始键鼠控制”，再重试。'
          : readiness.reason === 'config_not_found'
            ? '没有找到 Veyra 的 ps5-keyboard-map 配置文件，无法确认 × 的映射。请确认这是 Veyra 2.2.6 或更新版本。'
            : readiness.reason === 'cross_unbound'
              ? 'Veyra 的键鼠映射里 × 尚未绑定按键。请在 Veyra 的手柄面板里给它绑定一个键。'
              : 'Veyra 的键鼠映射当前不可用。'
        throw new ServiceError('veyra_not_ready', detail, 400)
      }
      const resolved = { mode: 'veyra-key', vk: readiness.vk, modifiers: readiness.modifiers, veyra: true, peasyo: false, armed: false, keyLabel: readiness.keyLabel, autoArm: this.settings.input.autoArm !== false }
      this.state.input = { mode: 'veyra-key', keyLabel: resolved.keyLabel, vk: resolved.vk, autoArm: resolved.autoArm }

      if (!resolved.autoArm) {
        await this.helper.call('activate', { hwnd }, 12000)
        resolved.armed = false
        this.#appendLog('info', `按设置跳过自动接管；假定 Veyra 已处于键鼠控制中，将发送映射键 ${resolved.keyLabel}（×）`)
        return resolved
      }

      // Deterministic arm + verify + re-arm. Veyra shows an overlay after F1
      // release ("已释放键鼠 / 点击画面开始键鼠控制") that we can verify via OCR.
      let captureMayBeActive = false
      try {
        await this.helper.call('activate', { hwnd }, 12000)
        await this.helper.call('pressKey', { hwnd, vk: VEYRA_UNLOCK_VK, modifiers: 0, holdMs: 70, activate: true }, 10000)
        await sleep(250, signal)
        await this.helper.call('click', { hwnd, x: 0.5, y: 0.55, activate: true }, 10000)
        captureMayBeActive = true
        await sleep(650, signal)
        await this.helper.call('pressKey', { hwnd, vk: VEYRA_UNLOCK_VK, modifiers: 0, holdMs: 70, activate: false }, 10000)
        captureMayBeActive = false
        await sleep(350, signal)
        await this.helper.call('capture', { hwnd, out: this.paths.armCheck }, 10000)
        const overlay = await this.helper.call('ocr', { image: this.paths.armCheck, lang: 'zh-Hans-CN', roi: ARM_CHECK_ROI }, 15000)
        const verified = /释放键|点击画面开始|键鼠控制/.test(compact(overlay.text, true))
        if (!verified) {
          throw new ServiceError('veyra_arm_unverified', '没能确认 Veyra 已进入键鼠控制。请点一下 Veyra 画面，确认出现“键鼠控制中”的提示后重试；也可以在按键方式中关闭“自动接管键鼠”，手动点好画面后再开始。', 400)
        }
        // We confirmed the click armed Veyra, then F1 released it. Arm it again.
        await this.helper.call('click', { hwnd, x: 0.5, y: 0.55, activate: true }, 10000)
        captureMayBeActive = true
        await sleep(650, signal)
        if (signal.aborted) throw new ServiceError('cancelled', '已取消', 409)
        resolved.armed = true
        this.#appendLog('info', `已接管 Veyra 键鼠控制；× 映射为 ${resolved.keyLabel}`)
        return resolved
      } catch (error) {
        if (captureMayBeActive) {
          try { await this.helper.call('pressKey', { hwnd, vk: VEYRA_UNLOCK_VK, modifiers: 0, holdMs: 70, activate: false }, 6000) } catch { }
        }
        throw error
      }
    } catch (error) {
      if (signal.aborted) throw new ServiceError('cancelled', '已取消', 409)
      throw this.#errorPayload(error)
    }
  }

  async start() {
    if (this.#isBusy()) throw new ServiceError('already_running', '已经有一轮自动运行正在进行', 409)
    if (!this.settings.target) throw new ServiceError('target_required', '请先选择目标窗口')
    try {
      const status = await this.helper.call('state', { hwnd: this.settings.target.hwnd }, 6000)
      if (!status.exists) throw new ServiceError('window_missing', '目标窗口已关闭；请重新选择', 404)
    } catch (error) {
      throw error instanceof ServiceError ? error : new ServiceError('window_missing', '目标窗口已关闭；请重新选择', 404)
    }
    this.#validateDetection()
    this.#validateInputForStart()

    const runCtx = {
      runId: crypto.randomUUID(), controller: new AbortController(), startedAt: Date.now(),
      deadlineAt: Date.now() + this.settings.timing.timeoutMinutes * 60000, finished: false,
      input: null, veyraArmed: false, attempts: 0, lastDetection: null, done: null,
      targetSnapshot: clone(this.settings.target), settingsSnapshot: clone(this.settings),
    }
    this.currentRun = runCtx
    this.state = {
      ...this.#freshState(), status: 'starting', runId: runCtx.runId, startedAt: new Date(runCtx.startedAt).toISOString(),
      deadlineAt: new Date(runCtx.deadlineAt).toISOString(), timeoutMinutes: this.settings.timing.timeoutMinutes,
      maxAttempts: this.settings.timing.maxAttempts, message: '正在确认目标窗口与输入方式…',
    }
    this.#appendLog('info', `开始运行：目标 ${this.settings.target.processName} · ${this.settings.target.title}（检测布局 ${this.#activeLayout().label}，窗口客户区 ${this.settings.window.width}×${this.settings.window.height}）`)
    let input
    try {
      input = await this.#prepareInput(runCtx)
      if (runCtx.controller.signal.aborted) throw new ServiceError('cancelled', '已取消', 409)
      runCtx.input = input
      if (input.veyra && input.armed) runCtx.veyraArmed = true
      this.state.status = 'running'
      this.state.message = input.veyra || input.peasyo ? '正在循环：按 × → 等待画面 → 检测' : '正在循环：发送按键 → 等待画面 → 检测'
      this.#appendLog('info', input.background
        ? '循环已启动（PeaSyo 后台模式）。命中目标、超限或手动停止时结束；目标窗口可被遮挡，但不要最小化。'
        : '循环已启动。命中目标、超限、窗口失去前台或手动停止时都会结束。')
    } catch (error) {
      const err = this.#errorPayload(error)
      await this.#finishRun(runCtx, 'error', err.code || 'start_failed', err.message)
      if (this.currentRun === runCtx) this.currentRun = null
      throw err
    }
    runCtx.done = this.#runLoop(runCtx).catch(async (error) => {
      if (!runCtx.finished) {
        const err = this.#errorPayload(error)
        await this.#finishRun(runCtx, 'error', err.code || 'internal_error', err.message)
      }
    }).finally(() => { if (this.currentRun === runCtx) this.currentRun = null })
    return await this.getState()
  }

  async #runLoop(runCtx) {
    const signal = runCtx.controller.signal
    const timing = this.settings.timing
    const hwnd = runCtx.targetSnapshot.hwnd
    const input = runCtx.input
    while (true) {
      if (signal.aborted) return await this.#finishRun(runCtx, 'stopped', 'user', '已由用户停止')
      if (Date.now() >= runCtx.deadlineAt) return await this.#finishRun(runCtx, 'stopped', 'timeout', `已达到最长运行时间（${timing.timeoutMinutes} 分钟），已停止按键`)
      if (timing.maxAttempts > 0 && this.state.attempts >= timing.maxAttempts) return await this.#finishRun(runCtx, 'stopped', 'max-attempts', `已达到最大尝试次数（${timing.maxAttempts} 次），已停止按键`)

      try {
        if (input.mode === 'peasyo-ws') {
          await this.helper.call('peasyoPress', { button: 'cross', holdMs: timing.pressHoldMs }, 15000)
        } else {
          await this.helper.call('pressKey', { hwnd, vk: input.vk, modifiers: input.modifiers, holdMs: timing.pressHoldMs, activate: false }, 15000)
        }
      } catch (error) {
        if (signal.aborted) return await this.#finishRun(runCtx, 'stopped', 'user', '已由用户停止')
        return await this.#finishWithError(runCtx, error, 'press')
      }
      this.state.attempts++
      runCtx.attempts = this.state.attempts
      this.state.lastPressAt = nowIso()
      this.state.nextAttemptAt = null
      this.#appendLog('info', input.mode === 'peasyo-ws'
        ? `第 ${this.state.attempts} 次：已通过 PeaSyo 本地 WebSocket 按下 ×（Cross）`
        : `第 ${this.state.attempts} 次：已按下 ×（${input.keyLabel}）`)

      await sleep(timing.settleMs, signal)
      if (signal.aborted) return await this.#finishRun(runCtx, 'stopped', 'user', '已由用户停止')

      try {
        const win = await this.helper.call('state', { hwnd }, 6000)
        if (!win.exists) return await this.#finishRun(runCtx, 'error', 'window-lost', '目标窗口已关闭，已停止按键')
        if (win.minimized) return await this.#finishRun(runCtx, 'error', 'window-minimized', '目标窗口被最小化，无法读取画面，已停止按键（可被遮挡，但请不要最小化）')
        if (input.mode !== 'peasyo-ws' && !win.foreground) return await this.#finishRun(runCtx, 'stopped', 'foreground-lost', '目标窗口离开前台，已安全停止。回到本页即可重新开始。')
      } catch (error) {
        if (signal.aborted) return await this.#finishRun(runCtx, 'stopped', 'user', '已由用户停止')
        return await this.#finishWithError(runCtx, error, 'state')
      }
      if (signal.aborted) return await this.#finishRun(runCtx, 'stopped', 'user', '已由用户停止')

      let shot
      try {
        shot = await this.#captureInto(this.paths.latest)
      } catch (error) {
        if (signal.aborted) return await this.#finishRun(runCtx, 'stopped', 'user', '已由用户停止')
        return await this.#finishWithError(runCtx, error, 'capture')
      }
      this.latestShotSeq++
      this.state.latestShot = { id: `shot-${this.latestShotSeq}`, attempt: this.state.attempts, at: nowIso(), width: Number(shot.width), height: Number(shot.height) }
      if (signal.aborted) return await this.#finishRun(runCtx, 'stopped', 'user', '已由用户停止')

      let detection
      try {
        detection = await this.#detect(this.paths.latest)
      } catch (error) {
        if (signal.aborted) return await this.#finishRun(runCtx, 'stopped', 'user', '已由用户停止')
        return await this.#finishWithError(runCtx, error, 'detect')
      }
      runCtx.lastDetection = detection
      this.state.lastAttempt = {
        attempt: this.state.attempts, at: nowIso(), matched: detection.matched, kind: detection.kind, scanMode: detection.scanMode ?? null,
        summary: detection.summary, score: detection.score ?? null, recognized: detection.recognized ?? null,
        bounds: detection.bounds ?? null, sequence: this.latestShotSeq,
        effectUnrecognized: detection.effectUnrecognized === true, fallbackTerms: detection.fallbackTerms ?? [],
        effectTypeMismatch: detection.effectTypeMismatch === true, mismatchTerms: detection.mismatchTerms ?? [],
      }
      if (signal.aborted) return await this.#finishRun(runCtx, 'stopped', 'user', '已由用户停止')

      if (detection.matched) {
        if (detection.effectTypeMismatch) {
          this.#appendLog('warn', `第 ${this.state.attempts} 次：词条名称命中但效果字母/数字类型不一致（${detection.summary}），按保底停止`)
          const terms = detection.mismatchTerms?.length > 0 ? detection.mismatchTerms.join('、') : detection.summary
          const message = `第 ${this.state.attempts} 次尝试：候补列表词条名称已命中（${terms}），但填写的是${effectKindLabel(detection.targets, detection.mismatchTerms)}，画面识别结果却是相反类型，疑似 OCR 识别错误，已按保底停止并提醒。请核对最终画面。`
          return await this.#finishRun(runCtx, 'completed', 'target-effect-type-mismatch', message)
        }
        if (detection.effectUnrecognized) {
          this.#appendLog('warn', `第 ${this.state.attempts} 次：词条名称命中但效果未识别（${detection.summary}），按保底停止`)
          const terms = detection.fallbackTerms?.length > 0 ? detection.fallbackTerms.join('、') : detection.summary
          const message = `第 ${this.state.attempts} 次尝试：候补列表词条名称已命中（${terms}），但该行效果未被识别，已按保底停止并提醒。请核对最终画面中的实际效果。`
          return await this.#finishRun(runCtx, 'completed', 'target-name-fallback', message)
        }
        this.#appendLog('success', `第 ${this.state.attempts} 次：命中目标（${detection.summary}）`)
        const message = detection.kind === 'image'
          ? `第 ${this.state.attempts} 次尝试命中目标图片（${detection.summary}），已停止按键`
          : `第 ${this.state.attempts} 次尝试识别到目标内容：${detection.matchedTerms.join('、')}。已停止按键`
        return await this.#finishRun(runCtx, 'completed', 'target-found', message)
      }
      this.#appendLog('info', `第 ${this.state.attempts} 次：未命中（${detection.summary}）`)

      if (timing.maxAttempts > 0 && this.state.attempts >= timing.maxAttempts) {
        return await this.#finishRun(runCtx, 'stopped', 'max-attempts', `已达到最大尝试次数（${timing.maxAttempts} 次），未发现目标，已停止按键`)
      }
      if (Date.now() >= runCtx.deadlineAt) {
        return await this.#finishRun(runCtx, 'stopped', 'timeout', `已达到最长运行时间（${timing.timeoutMinutes} 分钟），未发现目标，已停止按键`)
      }
      this.state.nextAttemptAt = new Date(Date.now() + timing.intervalMs).toISOString()
      await sleep(timing.intervalMs, signal)
    }
  }

  async #finishWithError(runCtx, error, stage) {
    const err = this.#errorPayload(error)
    if (['target_not_foreground', 'foreground_denied'].includes(err.code)) {
      return await this.#finishRun(runCtx, 'stopped', 'foreground-lost', '目标窗口离开前台或无法取得焦点，已安全停止')
    }
    if (err.code === 'window_missing') return await this.#finishRun(runCtx, 'error', 'window-lost', '目标窗口已关闭，已停止按键')
    if (err.code === 'window_minimized') return await this.#finishRun(runCtx, 'error', 'window-minimized', '目标窗口被最小化，无法读取画面，已停止按键（可被遮挡，但请不要最小化）')
    if (['peasyo_session_missing', 'peasyo_ws_failed'].includes(err.code)) {
      return await this.#finishRun(runCtx, 'error', 'peasyo-session-lost', `PeaSyo 后台串流控制不可用，已停止按键：${err.message}`)
    }
    const prefix = stage === 'capture' ? '读取目标画面失败' : stage === 'detect' ? '检测画面失败' : stage === 'press' ? '发送 × 失败' : '检查目标窗口失败'
    return await this.#finishRun(runCtx, 'error', err.code || 'internal_error', `${prefix}：${err.message}`)
  }

  async #releaseVeyra(runCtx) {
    if (!runCtx.veyraArmed || runCtx.input?.veyra !== true) return
    const hwnd = runCtx.targetSnapshot.hwnd
    try {
      const win = await this.helper.call('state', { hwnd }, 4000)
      if (!win.exists || !win.foreground) return
      await this.helper.call('pressKey', { hwnd, vk: VEYRA_UNLOCK_VK, modifiers: 0, holdMs: 70, activate: false }, 6000)
      this.#appendLog('info', '已发送 F1，释放 Veyra 的键鼠控制')
    } catch { }
  }

  async #finishRun(runCtx, status, reason, message) {
    if (runCtx.finished) return await this.getState()
    runCtx.finished = true
    this.state.status = status
    this.state.reason = reason
    this.state.message = message
    this.state.finishedAt = nowIso()
    this.state.nextAttemptAt = null
    this.state.stopping = false
    const level = status === 'completed' && !['target-name-fallback', 'target-effect-type-mismatch'].includes(reason) ? 'success' : (status === 'error' || status === 'completed' || reason === 'max-attempts' || reason === 'timeout') ? 'warn' : 'info'
    this.#appendLog(level, `运行结束：${message}`)

    await this.#releaseVeyra(runCtx)

    const shouldNotify = status === 'completed' || status === 'error' || ['max-attempts', 'timeout', 'window-minimized'].includes(reason)
    if (shouldNotify) {
      let title = '仁王3刷魂核词条助手已停止'
      let notifyMessage = message
      let kind = status === 'completed' ? 'success' : 'error'
      if (status === 'completed') {
        if (reason === 'target-effect-type-mismatch') {
          title = '词条名称命中，但效果类型不一致'
          kind = 'info'
        } else if (reason === 'target-name-fallback') {
          title = '词条名称命中，但效果未识别'
          kind = 'info'
        } else {
          title = '目标内容已出现'
          kind = 'success'
        }
      } else if (reason === 'max-attempts') {
        title = '已达到最大尝试次数'
        kind = 'info'
      } else if (reason === 'timeout') {
        title = '已达到最长运行时间'
        kind = 'info'
      }
      if (this.state.input?.mode === 'veyra-key' && runCtx.veyraArmed) notifyMessage += '。键鼠控制已释放。'
      try {
        await this.helper.call('notify', { title, message: notifyMessage, kind }, 5000)
      } catch (error) {
        this.#appendLog('warn', `桌面通知发送失败：${error?.message || error}`)
      }
    }

    const runDir = path.join(this.paths.runsDir, runCtx.runId)
    try {
      fs.mkdirSync(runDir, { recursive: true })
      if (fs.existsSync(this.paths.latest)) fs.copyFileSync(this.paths.latest, path.join(runDir, 'final.png'))
      fs.writeFileSync(path.join(runDir, 'result.json'), JSON.stringify({
        runId: runCtx.runId, status, reason, message, attempts: this.state.attempts,
        startedAt: new Date(runCtx.startedAt).toISOString(), finishedAt: this.state.finishedAt,
        lastAttempt: this.state.lastAttempt, lastTest: this.state.lastTest,
        settings: runCtx.settingsSnapshot,
      }, null, 2), 'utf8')
      this.#pruneRuns(20)
    } catch (error) {
      this.#appendLog('warn', `保存运行结果失败：${error?.message || error}`)
    }
    return await this.getState()
  }

  #pruneRuns(keep) {
    try {
      const dirs = fs.readdirSync(this.paths.runsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(this.paths.runsDir, d.name))
      dirs.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      for (const dir of dirs.slice(keep)) fs.rmSync(dir, { recursive: true, force: true })
    } catch { }
  }

  async stop() {
    const runCtx = this.currentRun
    if (!runCtx) return await this.getState()
    if (!runCtx.controller.signal.aborted) {
      runCtx.controller.abort('user')
      if (['starting', 'running', 'stopping'].includes(this.state.status)) {
        this.state.status = 'stopping'
        this.state.stopping = true
        this.state.message = '正在停止…'
        this.#appendLog('info', '收到停止请求，正在停止循环…')
      }
    }
    return await this.getState()
  }

  imagePath(kind) {
    switch (kind) {
      case 'preview': return this.previewMeta ? this.paths.preview : null
      case 'template': return this.settings.detection.template && fs.existsSync(this.paths.template) ? this.paths.template : null
      case 'latest': return this.state.latestShot && fs.existsSync(this.paths.latest) ? this.paths.latest : null
      case 'arm-check': return fs.existsSync(this.paths.armCheck) ? this.paths.armCheck : null
      default: return null
    }
  }

  async dispose() {
    try { this.currentRun?.controller.abort('dispose') } catch { }
    this.currentRun?.done?.catch(() => { })
    this.helper.close()
  }
}
