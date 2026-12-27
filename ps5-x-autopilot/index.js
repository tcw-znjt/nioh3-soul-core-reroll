import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { AutopilotService, ServiceError } from './lib/service.js'

export const inject = ['tools', 'webServer']

const API_BASE = '/api/ps5-autopilot'
const TOOL_NAME = 'ps5_autopilot'

function pluginRoot() {
  return path.dirname(fileURLToPath(import.meta.url))
}

function resolveDataDir() {
  if (process.env.PS5_AUTOPILOT_DATA_DIR) return path.resolve(process.env.PS5_AUTOPILOT_DATA_DIR)
  const base = process.env.LOCALAPPDATA || process.env.APPDATA || path.join(os.homedir(), '.local', 'share')
  return path.join(base, 'dsh-ps5-autopilot')
}

function json(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 512 * 1024) throw new ServiceError('request_too_large', '请求内容过大', 413)
    chunks.push(chunk)
  }
  if (size === 0) return {}
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
    return parsed
  } catch {
    throw new ServiceError('invalid_json', '请求内容不是有效的 JSON 对象', 400)
  }
}

function compactState(state) {
  return {
    status: state.status, reason: state.reason, message: state.message, runId: state.runId,
    startedAt: state.startedAt, finishedAt: state.finishedAt, attempts: state.attempts,
    maxAttempts: state.maxAttempts, timeoutMinutes: state.timeoutMinutes, deadlineAt: state.deadlineAt,
    nextAttemptAt: state.nextAttemptAt, input: state.input, targetState: state.targetState,
    veyra: state.veyra, lastAttempt: state.lastAttempt, lastTest: state.lastTest,
    latestShot: state.latestShot, preview: state.preview, template: state.template,
    helperError: state.helperError, stopping: state.stopping,
    logs: state.logs.slice(-8),
  }
}

function createTool(service) {
  return {
    name: TOOL_NAME,
    host: 'independent',
    timeoutMs: 60000,
    description: 'Inspect and control the local PS5 X-key loop for a selected Windows window. The loop presses the mapped X key first, waits for the target picture, checks Chinese/English OCR text or an image template, and stops with a desktop notification when the target is found. start sends real input to the foreground target; preview, test_detection and status do not press any key.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['status', 'list_windows', 'select_target', 'update_settings', 'capture_preview', 'set_target_image', 'clear_template', 'start', 'stop', 'test_detection'],
          description: 'status/test_detection/preview are read-only with respect to input; start actually presses the mapped key in the target window until a stop condition.',
        },
        hwnd: { type: 'string', description: 'Target top-level window handle from list_windows, as a decimal string.' },
        settings: { type: 'object', description: 'Partial settings for update_settings: input, detection and timing objects. Detection template is set only with set_target_image.', additionalProperties: true },
        previewId: { type: 'string', description: 'Preview id returned by capture_preview. Omit to use the current preview for set_target_image.' },
        roi: { type: 'array', items: { type: 'number' }, minItems: 4, maxItems: 4, description: 'Normalized [x, y, width, height] rectangle in 0..1 coordinates.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render(_args, value) {
        return [{ type: 'text', text: JSON.stringify(value, null, 2).slice(0, 12000) }]
      },
    },
    async execute(args) {
      const action = args?.action
      try {
        if (action === 'status') return compactState(await service.getState())
        if (action === 'list_windows') {
          const { windows, veyra } = await service.listWindows()
          return { windows: windows.map((w) => ({ hwnd: w.hwnd, pid: w.pid, processName: w.processName, title: w.title, isForeground: w.isForeground, isVeyra: w.isVeyra, minimized: w.minimized })), veyra }
        }
        if (action === 'select_target') return compactState(await service.selectTarget(args?.hwnd))
        if (action === 'update_settings') return compactState(await service.updateSettings(args?.settings))
        if (action === 'capture_preview') return { ok: true, state: compactState(await service.capturePreview()) }
        if (action === 'set_target_image') {
          const current = await service.getState()
          const previewId = args?.previewId || current.preview?.id
          return { ok: true, state: compactState(await service.setTargetFromPreview(previewId, args?.roi)) }
        }
        if (action === 'clear_template') return { ok: true, state: compactState(await service.clearTemplate()) }
        if (action === 'start') return { ok: true, state: compactState(await service.start()) }
        if (action === 'stop') return { ok: true, state: compactState(await service.stop()) }
        if (action === 'test_detection') {
          const result = await service.testDetection()
          return { ok: true, detection: result.detection, state: compactState(result.state) }
        }
        return { ok: false, error: { code: 'unknown_action', message: `Unknown action: ${action}` } }
      } catch (error) {
        if (error instanceof ServiceError) return { ok: false, error: { code: error.code, message: error.message } }
        return { ok: false, error: { code: 'internal_error', message: error?.message || String(error) } }
      }
    },
  }
}

/**
 * Host half of the PS5 X Auto-Detect plugin. All operations live on the local
 * Windows helper and persistent settings directory; the browser page only calls
 * the authenticated same-origin API below.
 */
export function apply(ctx) {
  const log = (level, message) => {
    try {
      const logger = ctx.logger
      const fn = logger?.[level]
      if (typeof fn === 'function') fn.call(logger, `[ps5-x-autopilot] ${message}`)
    } catch { }
  }
  const root = pluginRoot()
  const service = new AutopilotService({
    pluginDir: root,
    dataDir: resolveDataDir(),
    helperPath: path.join(root, 'bin', 'win-x64-v2', 'Ps5LoopHelper.exe'),
    log,
  })

  const handleApi = async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost')
    if (!url.pathname.startsWith(API_BASE)) return json(res, 404, { ok: false, error: { code: 'not_found', message: 'Not found' } })
    const sub = url.pathname.slice(API_BASE.length).replace(/^\/+/u, '')
    try {
      if (req.method === 'GET') {
        if (sub === 'state') return json(res, 200, { ok: true, state: await service.getState() })
        if (sub === 'windows') {
          const result = await service.listWindows()
          return json(res, 200, { ok: true, ...result })
        }
        if (sub === 'image' || sub.startsWith('image/')) {
          const kind = sub === 'image' ? String(url.searchParams.get('kind') || '') : sub.slice('image/'.length)
          const file = service.imagePath(kind)
          if (!file) return json(res, 404, { ok: false, error: { code: 'image_missing', message: 'Image is not available' } })
          const body = fs.readFileSync(file)
          res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store', 'content-length': body.length })
          res.end(body)
          return
        }
        return json(res, 404, { ok: false, error: { code: 'not_found', message: 'Unknown API endpoint' } })
      }
      if (req.method !== 'POST') return json(res, 405, { ok: false, error: { code: 'method_not_allowed', message: 'Method not allowed' } })
      if (req.headers['x-ps5-autopilot'] !== '1') return json(res, 403, { ok: false, error: { code: 'csrf_header_required', message: 'Missing local API header' } })
      const body = await readJsonBody(req)
      if (sub === 'select-target') return json(res, 200, { ok: true, state: await service.selectTarget(body.hwnd) })
      if (sub === 'settings') return json(res, 200, { ok: true, state: await service.updateSettings(body.settings) })
      if (sub === 'preview') return json(res, 200, { ok: true, state: await service.capturePreview() })
      if (sub === 'template') return json(res, 200, { ok: true, state: await service.setTargetFromPreview(body.previewId, body.roi) })
      if (sub === 'clear-template') return json(res, 200, { ok: true, state: await service.clearTemplate() })
      if (sub === 'start') return json(res, 200, { ok: true, state: await service.start() })
      if (sub === 'stop') return json(res, 200, { ok: true, state: await service.stop() })
      if (sub === 'test') {
        const result = await service.testDetection()
        return json(res, 200, { ok: true, state: result.state, detection: result.detection })
      }
      return json(res, 404, { ok: false, error: { code: 'not_found', message: 'Unknown API endpoint' } })
    } catch (error) {
      if (error instanceof ServiceError) return json(res, error.status || 400, { ok: false, error: { code: error.code, message: error.message } })
      log('error', `API ${req.method} ${url.pathname} failed: ${error?.stack || error}`)
      return json(res, 500, { ok: false, error: { code: 'internal_error', message: error?.message || 'Internal error' } })
    }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: API_BASE,
    auth: 'required',
    handler: handleApi,
  }), 'ps5-x-autopilot: local API')
  ctx.effect(() => ctx.tools.register(createTool(service)), 'ps5-x-autopilot: agent tool')
  ctx.effect(() => () => { void service.dispose() }, 'ps5-x-autopilot: helper lifecycle')
}
