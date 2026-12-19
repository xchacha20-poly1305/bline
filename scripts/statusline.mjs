#!/usr/bin/env node

import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const BAR_CELLS = 14
const NEARLY_FULL_PERCENT = 80
const NEARLY_FULL_MARK = '🈵'

// Checked in order, so a name that contains two families takes the first.
// `orchestrator` precedes element codenames so "Orchestrator (Neon)" matches orchestrator.
const MODEL_FAMILIES = [
  { part: 'mythos', color: '#FF4040', emoji: '🐉', emojiWidth: 2 },
  { part: 'fable', color: '#FFD700', emoji: '📖', emojiWidth: 2 },
  { part: 'opus', color: '#9DC1FF', emoji: '🐱', emojiWidth: 2 },
  { part: 'sonnet', color: '#FF79C6', emoji: '🎵', emojiWidth: 2 },
  { part: 'haiku', color: '#9AE65C', emoji: '🥺', emojiWidth: 2 },
  { part: 'orchestrator', color: '#C792EA', emoji: '🎼', emojiWidth: 2 },
  { part: 'neon', color: '#5CE1E6', emoji: '🔮', emojiWidth: 2 },
  { part: 'argon', color: '#89DDFF', emoji: '🫧', emojiWidth: 2 },
  { part: 'carbon', color: '#B0BEC5', emoji: '💎', emojiWidth: 2 },
  { part: 'hydrogen', color: '#7FDBFF', emoji: '💧', emojiWidth: 2 },
  { part: 'helium', color: '#FF8FA3', emoji: '🎈', emojiWidth: 2 },
  { part: 'pro', color: '#7AA2F7', emoji: '🌟', emojiWidth: 2 },
  { part: 'flash', color: '#FFD84D', emoji: '⚡', emojiWidth: 2 },
  { part: 'gemini', color: '#8AB4F8', emoji: '✦', emojiWidth: 1 },
]

const EFFORT_COLORS = {
  xhigh: '#FF4040',
  high: '#FF9A3C',
  medium: '#FFD84D',
  low: '#5FD75F',
}
const EFFORT_OTHER_COLOR = '#A8D4FF'
const RAINBOW_EFFORTS = new Set(['ultra', 'ultracode', 'max'])
const RAINBOW = ['#FF4040', '#FF9A3C', '#FFD84D', '#5FD75F', '#5FAFFF', '#8C7CFF', '#E070FF']

const KNOWN_EFFORTS = new Set([
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
  'ultra',
  'ultracode',
])

const CYCLE_MODE_COLORS = {
  'accept-edits': '#5FD75F',
  auto: '#FFD84D',
  plan: '#5FAFFF',
}

const FILL_COLORS = [
  [50, '#5FD75F'],
  [NEARLY_FULL_PERCENT, '#FFD84D'],
  [Infinity, '#FF4040'],
]

const RESET = '\x1b[0m'
const DIM = '\x1b[2m'

function fg(hex, text) {
  const value = parseInt(hex.slice(1), 16)
  const r = (value >> 16) & 255
  const g = (value >> 8) & 255
  const b = value & 255
  return `\x1b[38;2;${r};${g};${b}m${text}${RESET}`
}

function dim(text) {
  return `${DIM}${text}${RESET}`
}

function fillColor(percent) {
  return FILL_COLORS.find(([bound]) => percent < bound)?.[1] ?? '#FF4040'
}

export function modelFamily(model) {
  const lower = model.toLowerCase()
  return MODEL_FAMILIES.find(({ part }) => lower.includes(part))
}

function stripClaudePrefix(name) {
  const lower = name.toLowerCase()
  if (lower.startsWith('claude ')) {
    return name.slice('claude '.length).trim()
  }
  if (lower.startsWith('claude-')) {
    return name.slice('claude-'.length).trim()
  }
  return name
}

export function parseModel(modelObj) {
  if (!modelObj || typeof modelObj !== 'object') {
    return null
  }

  const hasDisplayName = typeof modelObj.display_name === 'string' && modelObj.display_name.trim() !== ''
  const raw = hasDisplayName
    ? modelObj.display_name.trim()
    : typeof modelObj.id === 'string'
      ? modelObj.id.trim()
      : ''

  if (raw === '') {
    return null
  }

  let name = raw
  let extractedEffort = null

  // Strip trailing parenthetical only when it is a known effort level,
  // preserving variant names like "Orchestrator (Neon)".
  if (name.endsWith(')')) {
    const openIdx = name.lastIndexOf('(')
    if (openIdx > 0) {
      const inner = name.slice(openIdx + 1, -1).trim()
      if (KNOWN_EFFORTS.has(inner.toLowerCase())) {
        name = name.slice(0, openIdx).trim()
        extractedEffort = inner.toLowerCase()
      }
    }
  } else if (!hasDisplayName) {
    // Fallback when only kebab-case id is present (e.g. "claude-opus-5-5-high").
    const dashIdx = name.lastIndexOf('-')
    if (dashIdx > 0) {
      const suffix = name.slice(dashIdx + 1).toLowerCase()
      if (KNOWN_EFFORTS.has(suffix)) {
        name = name.slice(0, dashIdx)
        extractedEffort = suffix
      }
    }
  }

  name = stripClaudePrefix(name)

  const explicitEffort =
    typeof modelObj.effort === 'string' && modelObj.effort.trim() !== ''
      ? modelObj.effort.trim()
      : typeof modelObj.effort === 'number'
        ? String(modelObj.effort)
        : null

  return {
    name,
    effort: explicitEffort ?? extractedEffort,
  }
}

export function formatTokens(tokens) {
  const units = [
    [1_000_000_000, 'B'],
    [1_000_000, 'M'],
    [1_000, 'K'],
  ]

  for (const [size, suffix] of units) {
    if (tokens >= size) {
      const value = tokens / size
      const digits = Number.isInteger(value) || value >= 100 ? 0 : 1
      return `${Number(value.toFixed(digits))}${suffix}`
    }
  }

  return String(tokens)
}

function renderEffort(effort) {
  const key = effort.toLowerCase()
  if (RAINBOW_EFFORTS.has(key)) {
    return [...effort]
      .map((char, index) => fg(RAINBOW[index % RAINBOW.length], char))
      .join('')
  }
  return fg(EFFORT_COLORS[key] ?? EFFORT_OTHER_COLOR, effort)
}

function usedPercent(context) {
  if (typeof context.used_percentage === 'number' && Number.isFinite(context.used_percentage)) {
    return Math.max(0, Math.round(context.used_percentage))
  }

  const size = context.context_window_size
  if (!size || size <= 0) {
    return 0
  }

  const usage = context.current_usage
  if (usage && typeof usage === 'object') {
    const tokens =
      (usage.input_tokens ?? 0) +
      (usage.output_tokens ?? 0) +
      (usage.cache_creation_input_tokens ?? 0) +
      (usage.cache_read_input_tokens ?? 0)
    return Math.max(0, Math.round((tokens / size) * 100))
  }

  return 0
}

function buildLeft(modelObj) {
  const parsed = parseModel(modelObj)
  if (!parsed) {
    return null
  }

  const family = modelFamily(parsed.name)
  let styled = ''
  let width = 0

  if (family) {
    styled += `${family.emoji} `
    width += family.emojiWidth + 1
    styled += fg(family.color, parsed.name)
  } else {
    styled += parsed.name
  }
  width += [...parsed.name].length

  if (parsed.effort !== null) {
    styled += ` (${renderEffort(parsed.effort)})`
    width += 3 + [...parsed.effort].length
  }

  return { styled, width }
}

function buildRight(context, cycleMode) {
  const mode = typeof cycleMode === 'string' ? cycleMode.trim() : ''
  const modeColor = CYCLE_MODE_COLORS[mode.toLowerCase()]
  const hasMode = mode !== ''

  const hasContext =
    context &&
    typeof context === 'object' &&
    typeof context.context_window_size === 'number' &&
    context.context_window_size > 0

  if (!hasMode && !hasContext) {
    return null
  }

  let styled = ''
  let width = 0

  if (hasMode) {
    styled += modeColor ? fg(modeColor, mode) : mode
    width += [...mode].length
  }

  if (hasContext) {
    if (hasMode) {
      styled += '  '
      width += 2
    }

    const percent = usedPercent(context)
    const filled = Math.round((Math.min(percent, 100) / 100) * BAR_CELLS)
    const color = fillColor(percent)
    const windowText = `of ${formatTokens(context.context_window_size)}`
    const percentText = `${percent}%`

    if (percent >= NEARLY_FULL_PERCENT) {
      styled += `${NEARLY_FULL_MARK} `
      width += 3
    }

    styled += fg(color, '█'.repeat(filled))
    styled += dim('░'.repeat(BAR_CELLS - filled))
    styled += ` (${fg(color, percentText)} ${dim(windowText)})`
    width += BAR_CELLS + 3 + percentText.length + 1 + windowText.length
  }

  return { styled, width }
}

export function renderStatusLine(payload) {
  if (!payload || typeof payload !== 'object') {
    return ''
  }

  const left = buildLeft(payload.model)
  const right = buildRight(payload.context_window, payload.cycle_mode)

  if (!left && !right) {
    return ''
  }

  const termWidth =
    typeof payload.terminal_width === 'number' && payload.terminal_width > 0
      ? payload.terminal_width
      : 0

  if (left && right) {
    const gap = termWidth > 0 ? Math.max(2, termWidth - left.width - right.width) : 2
    return `${left.styled}${' '.repeat(gap)}${right.styled}`
  }

  if (left) {
    return left.styled
  }

  const pad = termWidth > right.width ? termWidth - right.width : 0
  return `${' '.repeat(pad)}${right.styled}`
}

function isMain() {
  if (!process.argv[1]) {
    return false
  }
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])
  } catch {
    return false
  }
}

async function main() {
  const chunks = []
  for await (const chunk of process.stdin) {
    chunks.push(chunk)
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (raw === '') {
    return
  }

  const payload = JSON.parse(raw)
  const line = renderStatusLine(payload)
  if (line !== '') {
    process.stdout.write(`${line}\n`)
  }
}

if (isMain()) {
  main().catch(() => {
    process.exitCode = 0
  })
}
