import { Plugin } from "@opencode/plugin/tui"
import { createSignal } from "solid-js"
import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { createInterface } from "node:readline"

interface QuotaWindow {
  usedPercent: number
  windowDurationMins: number | null
  resetsAt: number | null
}

interface QuotaBucket {
  primary?: QuotaWindow | null
  secondary?: QuotaWindow | null
}

interface AppServerMessage {
  id?: number
  error?: unknown
  result?: {
    rateLimits?: QuotaBucket
    rateLimitsByLimitId?: Record<string, QuotaBucket>
  }
}

const REFRESH_INTERVAL = 120_000

async function readQuota(executable: string, signal: AbortSignal): Promise<QuotaWindow[]> {
  const child = spawn(executable, ["app-server"], {
    stdio: ["pipe", "pipe", "ignore"],
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  })
  const lines = createInterface({ input: child.stdout })
  const send = (message: object) => child.stdin.write(`${JSON.stringify(message)}\n`)

  try {
    return await new Promise<QuotaWindow[]>((resolve, reject) => {
      child.once("error", reject)
      child.once("close", () => reject(new Error("Codex app-server exited before replying")))
      child.stdin.on("error", reject)
      lines.on("error", reject)
      lines.on("line", (line) => {
        try {
          const message = JSON.parse(line) as AppServerMessage
          if (message.id !== 1 && message.id !== 2) return
          if (message.error || !message.result) throw new Error("Codex quota request failed")

          if (message.id === 1) {
            send({ method: "initialized", params: {} })
            send({ id: 2, method: "account/rateLimits/read" })
            return
          }

          const bucket = message.result.rateLimitsByLimitId?.codex ?? message.result.rateLimits
          const windows = [bucket?.primary, bucket?.secondary].filter(
            (window): window is QuotaWindow => window != null && Number.isFinite(window.usedPercent),
          )
          if (!windows.length) throw new Error("Codex returned no quota windows")
          resolve(windows)
        } catch (error) {
          reject(error)
        }
      })

      send({
        id: 1,
        method: "initialize",
        params: {
          clientInfo: { name: "opencode_local_quota", title: "OpenCode Codex quota", version: "1.0.0" },
        },
      })
    })
  } finally {
    lines.close()
    child.stdin.end()
    child.kill()
  }
}

function formatDuration(minutes: number) {
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const remainder = minutes % 60
  if (days) return hours ? `${days}d${hours}h` : `${days}d`
  if (hours) return remainder ? `${hours}h${remainder}m` : `${hours}h`
  return `${remainder}m`
}

function formatWindow(window: QuotaWindow, now: number) {
  const duration = window.windowDurationMins
  const label = duration && duration > 0 ? formatDuration(duration) : "limit"
  const remaining = Math.round(100 - Math.min(100, Math.max(0, window.usedPercent)))
  if (!window.resetsAt) return `${label} ${remaining}%`

  const minutes = Math.ceil((window.resetsAt * 1000 - now) / 60_000)
  if (minutes <= 0) return `${label} resetting…`
  return `${label} ${remaining}% ${formatDuration(minutes)}`
}

export default Plugin.define({
  id: "local.codex-quota",
  setup(context) {
    const standalone = join(homedir(), ".local", "bin", "codex")
    const executable = existsSync(standalone) ? standalone : "codex"
    const stop = new AbortController()
    const [windows, setWindows] = createSignal<QuotaWindow[]>([])
    const [now, setNow] = createSignal(Date.now())
    const [unavailable, setUnavailable] = createSignal(false)

    const refresh = async () => {
      try {
        const latest = await readQuota(executable, stop.signal)
        if (stop.signal.aborted) return
        setWindows(latest)
        setNow(Date.now())
        setUnavailable(false)
      } catch {
        if (!stop.signal.aborted) setUnavailable(true)
      }
    }

    function status() {
      const current = windows()
      if (!current.length) return unavailable() ? "Codex limits: unavailable" : "Codex limits: loading…"
      const time = now()
      const limits = current.map((window) => formatWindow(window, time)).join(" • ")
      return `Codex limits: ${limits}${unavailable() ? " • stale" : ""}`
    }

    const removeStatus = context.ui.slot({
      prepend: "prompt.footer.status",
      render: () => (
        <text fg={context.theme.text.muted} flexShrink={0} wrapMode="none">
          {status()}
        </text>
      ),
    })
    void refresh()
    const refreshTimer = setInterval(() => void refresh(), REFRESH_INTERVAL)
    const countdownTimer = setInterval(() => setNow(Date.now()), 15_000)

    return () => {
      clearInterval(refreshTimer)
      clearInterval(countdownTimer)
      stop.abort()
      removeStatus()
    }
  },
})
