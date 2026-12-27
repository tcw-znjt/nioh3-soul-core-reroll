import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { dirname } from 'node:path'

export class HelperError extends Error {
  constructor(code, message) {
    super(message || code)
    this.name = 'HelperError'
    this.code = code || 'helper_error'
  }
}

/**
 * A small NDJSON client for the long-lived Windows helper process. One helper is
 * started lazily and reused for window enumeration, captures, OCR, matching and
 * input injection so each loop iteration does not pay several .NET startups.
 */
export class HelperClient {
  #exePath
  #child = null
  #rl = null
  #nextId = 1
  #pending = new Map()
  #stderr = ''
  #disposed = false
  #starting = null
  #onLog

  constructor(exePath, options = {}) {
    this.#exePath = exePath
    this.#onLog = options.log || (() => {})
  }

  get exePath() { return this.#exePath }

  async call(command, args = {}, timeoutMs = 15000) {
    if (this.#disposed) throw new HelperError('helper_disposed', 'The helper has been shut down')
    await this.#ensureStarted()
    const id = this.#nextId++
    const child = this.#child
    if (!child || child.exitCode !== null || !child.stdin || child.stdin.destroyed) {
      throw new HelperError('helper_unavailable', 'The helper process is not available')
    }
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!this.#pending.has(id)) return
        this.#pending.delete(id)
        reject(new HelperError('helper_timeout', `The helper did not answer ${command} within ${timeoutMs} ms`))
        this.#kill()
      }, timeoutMs)
      timer.unref?.()
      this.#pending.set(id, { resolve, reject, timer })
      try {
        child.stdin.write(JSON.stringify({ id, cmd: command, args }) + '\n')
      } catch (error) {
        clearTimeout(timer)
        this.#pending.delete(id)
        reject(new HelperError('helper_write_failed', error?.message || 'Could not write to helper'))
      }
    })
  }

  async #ensureStarted() {
    if (this.#disposed) throw new HelperError('helper_disposed', 'The helper has been shut down')
    if (this.#child && this.#child.exitCode === null) return
    if (this.#starting) return await this.#starting
    this.#starting = new Promise((resolve, reject) => {
      let ready = false
      let child
      try {
        child = spawn(this.#exePath, ['serve'], {
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe'],
          cwd: dirname(this.#exePath),
        })
      } catch (error) {
        this.#starting = null
        reject(new HelperError('helper_spawn_failed', error?.message || 'Could not start helper'))
        return
      }
      this.#child = child
      this.#stderr = ''
      child.stdout.setEncoding('utf8')
      child.stderr.setEncoding('utf8')
      child.stderr.on('data', (chunk) => { this.#stderr = (this.#stderr + chunk).slice(-8000) })
      this.#rl = createInterface({ input: child.stdout, crlfDelay: Infinity })
      this.#rl.on('line', (line) => {
        if (!line.trim()) return
        let message
        try { message = JSON.parse(line) } catch {
          this.#onLog('warn', `Unparsed helper line: ${line.slice(0, 300)}`)
          return
        }
        const pending = this.#pending.get(message.id)
        if (!pending) return
        this.#pending.delete(message.id)
        clearTimeout(pending.timer)
        if (message.ok) pending.resolve(message.result ?? {})
        else pending.reject(new HelperError(message.error?.code || 'helper_error', message.error?.message || 'Helper command failed'))
      })
      child.once('spawn', () => {
        ready = true
        this.#starting = null
        resolve()
      })
      child.once('error', (error) => {
        const err = new HelperError('helper_spawn_failed', error?.message || 'Could not start helper')
        this.#failPending(err)
        if (this.#child === child) this.#child = null
        this.#starting = null
        this.#rl?.close()
        this.#rl = null
        if (!ready) reject(err)
      })
      child.once('exit', (code, signal) => {
        const err = new HelperError('helper_exited', `The helper exited (${code ?? signal ?? 'unknown'})${this.#stderr ? `: ${this.#stderr.trim().slice(-500)}` : ''}`)
        this.#failPending(err)
        if (this.#child === child) this.#child = null
        this.#starting = null
        this.#rl?.close()
        this.#rl = null
        if (!ready) reject(err)
      })
    })
    return await this.#starting
  }

  #failPending(error) {
    for (const [, pending] of this.#pending) {
      clearTimeout(pending.timer)
      pending.reject(error)
    }
    this.#pending.clear()
  }

  #kill() {
    const child = this.#child
    this.#child = null
    if (!child) return
    try { child.stdin?.end() } catch { }
    try { child.kill() } catch { }
  }

  close() {
    if (this.#disposed) return
    this.#disposed = true
    this.#failPending(new HelperError('helper_disposed', 'The helper has been shut down'))
    const child = this.#child
    if (!child) return
    try { child.stdin?.write(JSON.stringify({ id: this.#nextId++, cmd: 'shutdown', args: {} }) + '\n') } catch { }
    const timer = setTimeout(() => { try { child.kill() } catch { } }, 700)
    timer.unref?.()
    this.#child = null
    this.#rl?.close()
    this.#rl = null
  }
}
