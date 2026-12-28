import fs from 'node:fs'
import path from 'node:path'

// Veyra button action 0 is Cross (×); PeaSyo uses the Xbox-style action name "A" for Cross.
export const VEYRA_CROSS_ACTION = 0
export const PEASYO_CROSS_ACTION = 'A'

export const VEYRA_PROCESS_RE = /^veyra(_qml_ui)?$/i
export const PEASYO_PROCESS_NAME = 'PeaSyo4Desk'

const VK_LABELS = {
  8: 'Backspace', 9: 'Tab', 13: 'Enter', 16: 'Shift', 17: 'Ctrl', 18: 'Alt', 19: 'Pause',
  20: 'CapsLock', 27: 'Esc', 32: 'Space', 33: 'PageUp', 34: 'PageDown', 35: 'End', 36: 'Home',
  37: '←', 38: '↑', 39: '→', 40: '↓', 45: 'Insert', 46: 'Delete',
  65: 'A', 66: 'B', 67: 'C', 68: 'D', 69: 'E', 70: 'F', 71: 'G', 72: 'H', 73: 'I', 74: 'J',
  75: 'K', 76: 'L', 77: 'M', 78: 'N', 79: 'O', 80: 'P', 81: 'Q', 82: 'R', 83: 'S', 84: 'T',
  85: 'U', 86: 'V', 87: 'W', 88: 'X', 89: 'Y', 90: 'Z',
  112: 'F1', 113: 'F2', 114: 'F3', 115: 'F4', 116: 'F5', 117: 'F6', 118: 'F7', 119: 'F8',
  120: 'F9', 121: 'F10', 122: 'F11', 123: 'F12',
  162: 'LeftCtrl', 163: 'RightCtrl', 160: 'LeftShift', 161: 'RightShift', 164: 'LeftAlt', 165: 'RightAlt',
}

export function vkLabel(vk) {
  if (VK_LABELS[vk]) return VK_LABELS[vk]
  if (vk >= 48 && vk <= 57) return String.fromCharCode(vk)
  if (vk >= 96 && vk <= 105) return `Num${vk - 96}`
  return `VK ${vk}`
}

export function bindingLabel(binding) {
  const vk = binding & 0x1ff
  const modifiers = (binding >> 9) & 7
  const parts = []
  if (modifiers & 2) parts.push('Ctrl')
  if (modifiers & 4) parts.push('Alt')
  if (modifiers & 1) parts.push('Shift')
  parts.push(vkLabel(vk))
  return parts.join('+')
}

// Each streaming software keeps its OWN normalized candidate-list layout and
// capture proportions. Within one software the same coordinates apply at any
// stream resolution or window size: the plugin always captures the complete
// 16:9 game frame (Veyra's borderless window is its game frame; PeaSyo's client
// area is captured without its title bar) and forces the client area to 16:9.
// Coordinates are normalized to that full 16:9 frame.
//
// Veyra: measured from a complete 1920x1080 Veyra frame. The old x 0.575-0.995
// / rows 0.3333-0.9200 numbers were derived from a zoomed top-left crop of a
// larger frame (the pre-DPI-fix 1600x900 capture) and are retired.
// PeaSyo: measured from a complete PeaSyo 1080p client frame.
export const CANDIDATE_ROW_LAYOUT_VEYRA = Object.freeze([
  Object.freeze({ y0: 0.23195, y1: 0.3057 }),
  Object.freeze({ y0: 0.3057, y1: 0.3814 }),
  Object.freeze({ y0: 0.3814, y1: 0.4563 }),
  Object.freeze({ y0: 0.4563, y1: 0.5293 }),
  Object.freeze({ y0: 0.5293, y1: 0.60445 }),
])

export const CANDIDATE_ROW_LAYOUT_PEASYO = Object.freeze([
  Object.freeze({ y0: 0.2327, y1: 0.3057 }),
  Object.freeze({ y0: 0.3057, y1: 0.3814 }),
  Object.freeze({ y0: 0.3814, y1: 0.4563 }),
  Object.freeze({ y0: 0.4563, y1: 0.5293 }),
  Object.freeze({ y0: 0.5293, y1: 0.60414 }),
])

// Legacy alias (Veyra rows) kept for the existing test/imports.
export const CANDIDATE_ROW_LAYOUT = CANDIDATE_ROW_LAYOUT_VEYRA

export const CANDIDATE_LAYOUTS = Object.freeze({
  veyra: Object.freeze({
    name: 'veyra',
    label: 'Veyra 布局',
    rows: CANDIDATE_ROW_LAYOUT_VEYRA,
    x0: 0.40289,
    x1: 0.64,
    nameX1: 0.5844,
    effectX0: 0.58364,
    // Whole-list OCR classifies a line as an effect when its left edge is at or
    // right of this normalized x. Effect-only recovery uses the same threshold.
    effectX: 0.58356,
  }),
  peasyo: Object.freeze({
    name: 'peasyo',
    label: 'PeaSyo 布局',
    rows: CANDIDATE_ROW_LAYOUT_PEASYO,
    x0: 0.40297,
    x1: 0.64425,
    nameX1: 0.58737,
    effectX0: 0.58746,
    effectX: 0.58822,
  }),
})

export function detectSoftware(processName) {
  const name = String(processName || '')
  if (VEYRA_PROCESS_RE.test(name)) return 'veyra'
  if (name.toLowerCase() === PEASYO_PROCESS_NAME.toLowerCase()) return 'peasyo'
  return 'other'
}

/**
 * Layout for a target: each software has its own layout, independent of the
 * stream resolution or window size. Unknown windows fall back to the Veyra
 * layout (direct-key mode / legacy behavior).
 */
export function layoutForTarget(target) {
  return detectSoftware(target?.processName) === 'peasyo' ? CANDIDATE_LAYOUTS.peasyo : CANDIDATE_LAYOUTS.veyra
}

export function defaultPeasyoConfigPath(env = process.env) {
  const override = env.PEASYO_CONFIG_PATH
  if (override) return path.resolve(override)
  const base = env.APPDATA || (env.USERPROFILE ? path.join(env.USERPROFILE, 'AppData', 'Roaming') : null)
  return base ? path.join(base, 'peasyo4desk', 'config.json') : null
}

/** Read PeaSyo's electron-store config (never throws). */
export function loadPeasyoConfig(configPath) {
  const resolved = configPath || defaultPeasyoConfigPath()
  if (!resolved || !fs.existsSync(resolved)) {
    return { config: null, configPath: resolved || null, reason: 'config_not_found' }
  }
  try {
    const config = JSON.parse(fs.readFileSync(resolved, 'utf8'))
    if (!config || typeof config !== 'object') {
      return { config: null, configPath: resolved, reason: 'config_unreadable' }
    }
    return { config, configPath: resolved, reason: null }
  } catch {
    return { config: null, configPath: resolved, reason: 'config_unreadable' }
  }
}

const NAMED_KEYS = {
  Enter: 13,
  Backspace: 8,
  Tab: 9,
  Escape: 27,
  Esc: 27,
  ' ': 32,
  Spacebar: 32,
  Space: 32,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
  Insert: 45,
  Delete: 46,
  Home: 36,
  End: 35,
  PageUp: 33,
  PageDown: 34,
  F1: 112, F2: 113, F3: 114, F4: 115, F5: 116, F6: 117,
  F7: 118, F8: 119, F9: 120, F10: 121, F11: 122, F12: 123,
}

/**
 * Convert a PeaSyo keyboard-map key (the browser KeyboardEvent.key value stored
 * by PeaSyo's settings UI) into a Windows virtual-key code. Returns 0 when the
 * key cannot be injected reliably.
 */
export function peasyoKeyToVk(key) {
  const raw = String(key || '')
  if (/^[a-z]$/iu.test(raw)) return raw.toUpperCase().charCodeAt(0)
  if (/^[0-9]$/u.test(raw)) return raw.charCodeAt(0)
  return NAMED_KEYS[raw] || 0
}

function keyRank(key) {
  if (/^[a-z]$/iu.test(key)) return 0
  if (/^[0-9]$/u.test(key)) return 1
  return 2
}

/**
 * Resolve which keyboard key PeaSyo currently uses for PlayStation Cross (×).
 * PeaSyo calls that controller action "A" (the Cross button). Multiple keys can
 * be mapped to it; letters are preferred over Enter/arrow keys so the injected
 * key is unlikely to trigger unrelated dialog shortcuts.
 */
export function resolvePeasyoMapping(config) {
  const mapping = config?.settings?.input_mousekeyboard_maping
  if (!mapping || typeof mapping !== 'object') return { keys: [], usableKeys: [], chosenKey: null, vk: 0 }
  const keys = Object.entries(mapping)
    .filter(([, action]) => action === PEASYO_CROSS_ACTION)
    .map(([key]) => key)
  const usable = keys
    .map((key, index) => ({ key, index, vk: peasyoKeyToVk(key) }))
    .filter((entry) => entry.vk > 0)
    .sort((a, b) => keyRank(a.key) - keyRank(b.key) || a.index - b.index)
  const chosen = usable[0] || null
  return {
    keys,
    usableKeys: usable.map((entry) => entry.key),
    chosenKey: chosen?.key || null,
    vk: chosen?.vk || 0,
  }
}
