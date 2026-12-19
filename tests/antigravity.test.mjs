import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { ensureStatusline } from '../scripts/ensure-statusline.mjs'
import {
  formatTokens,
  modelFamily,
  parseModel,
  renderStatusLine,
} from '../scripts/statusline.mjs'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function stripAnsi(str) {
  let out = ''
  for (let i = 0; i < str.length; i++) {
    if (str[i] === '\x1b' && str[i + 1] === '[') {
      const end = str.indexOf('m', i + 2)
      if (end !== -1) {
        i = end
        continue
      }
    }
    out += str[i]
  }
  return out
}

describe('parseModel', () => {
  it('strips trailing effort parens and keeps Gemini prefix', () => {
    assert.deepEqual(
      parseModel({
        id: 'gemini-4-neon-xhigh',
        display_name: 'Gemini 4 Neon (XHigh)',
        effort: 'xhigh',
      }),
      { name: 'Gemini 4 Neon', effort: 'xhigh' },
    )
    assert.deepEqual(
      parseModel({
        id: 'Gemini 4 Argon (Medium)',
        display_name: 'Gemini 4 Argon (Medium)',
        effort: 'medium',
      }),
      { name: 'Gemini 4 Argon', effort: 'medium' },
    )
  })

  it('extracts effort from parens when model.effort is omitted', () => {
    assert.deepEqual(
      parseModel({
        id: 'gemini-4-carbon-low',
        display_name: 'Gemini 4 Carbon (Low)',
      }),
      { name: 'Gemini 4 Carbon', effort: 'low' },
    )
  })

  it('preserves non-effort parens like Orchestrator variants', () => {
    assert.deepEqual(
      parseModel({
        id: 'gemini-pro-orchestrator-neon',
        display_name: 'Orchestrator (Neon)',
      }),
      { name: 'Orchestrator (Neon)', effort: null },
    )
    assert.deepEqual(
      parseModel({
        id: 'gemini-pro-orchestrator',
        display_name: 'Orchestrator (Carbon)',
      }),
      { name: 'Orchestrator (Carbon)', effort: null },
    )
  })

  it('drops leading Claude prefix while keeping version', () => {
    assert.deepEqual(
      parseModel({
        id: 'claude-opus-5-5-high',
        display_name: 'Claude Opus 5.5 (High)',
        effort: 'high',
      }),
      { name: 'Opus 5.5', effort: 'high' },
    )
    assert.deepEqual(
      parseModel({
        id: 'claude-sonnet-5-5-medium',
        display_name: 'Claude Sonnet 5.5 (Medium)',
        effort: 'medium',
      }),
      { name: 'Sonnet 5.5', effort: 'medium' },
    )
  })

  it('falls back to kebab-case id when display_name is absent', () => {
    assert.deepEqual(
      parseModel({ id: 'claude-opus-5-5-low' }),
      { name: 'opus-5-5', effort: 'low' },
    )
    assert.deepEqual(
      parseModel({ id: 'gemini-4-hydrogen-medium' }),
      { name: 'gemini-4-hydrogen', effort: 'medium' },
    )
  })

  it('returns null for missing model', () => {
    assert.equal(parseModel(null), null)
    assert.equal(parseModel(undefined), null)
    assert.equal(parseModel({}), null)
  })
})

describe('modelFamily', () => {
  it('matches orchestrator before element codenames', () => {
    assert.equal(modelFamily('Orchestrator (Neon)')?.part, 'orchestrator')
    assert.equal(modelFamily('Orchestrator (Carbon)')?.part, 'orchestrator')
    assert.equal(modelFamily('Orchestrator (Argon)')?.part, 'orchestrator')
  })

  it('matches Claude and Gemini sub-families and fallback', () => {
    assert.equal(modelFamily('Opus 5.5')?.emoji, '🐱')
    assert.equal(modelFamily('Sonnet 5.5')?.emoji, '🎵')
    assert.equal(modelFamily('Gemini 4 Neon')?.emoji, '🔮')
    assert.equal(modelFamily('Gemini 4 Argon')?.emoji, '🫧')
    assert.equal(modelFamily('Gemini 4 Carbon')?.emoji, '💎')
    assert.equal(modelFamily('Gemini 4 Hydrogen')?.emoji, '💧')
    assert.equal(modelFamily('Gemini Helium')?.emoji, '🎈')
    assert.equal(modelFamily('Gemini 3 Pro')?.emoji, '🌟')
    assert.equal(modelFamily('Gemini 3 Flash')?.emoji, '⚡')
    assert.equal(modelFamily('Gemini Experimental')?.emoji, '✦')
    assert.equal(modelFamily('Custom Model'), undefined)
  })
})

describe('formatTokens', () => {
  it('formats standard and binary-megabyte window sizes', () => {
    assert.equal(formatTokens(1_048_576), '1M')
    assert.equal(formatTokens(1_000_000), '1M')
    assert.equal(formatTokens(200_000), '200K')
    assert.equal(formatTokens(128_000), '128K')
  })
})

describe('renderStatusLine', () => {
  it('renders model, effort and right-aligned context bar', () => {
    const line = renderStatusLine({
      model: {
        id: 'Gemini 4 Argon (Medium)',
        display_name: 'Gemini 4 Argon (Medium)',
        effort: 'medium',
      },
      context_window: {
        context_window_size: 1_048_576,
        used_percentage: 14.24,
      },
      terminal_width: 80,
    })

    const plain = stripAnsi(line)
    assert.ok(plain.startsWith('🫧 Gemini 4 Argon (medium)'))
    assert.ok(plain.endsWith('██░░░░░░░░░░░░ (14% of 1M)'))
    // 🫧 is a surrogate pair (length 2) and occupies 2 terminal columns, so plain.length === 80
    assert.equal(plain.length, 80)
  })

  it('shows nearly full mark at >= 80%', () => {
    const line = renderStatusLine({
      model: {
        id: 'claude-opus-5-5-high',
        display_name: 'Claude Opus 5.5 (High)',
        effort: 'high',
      },
      context_window: {
        context_window_size: 1_000_000,
        used_percentage: 80,
      },
      terminal_width: 80,
    })

    const plain = stripAnsi(line)
    assert.ok(plain.startsWith('🐱 Opus 5.5 (high)'))
    assert.ok(plain.endsWith('🈵 ███████████░░░ (80% of 1M)'))
  })

  it('omits context bar when context_window_size is 0', () => {
    const line = renderStatusLine({
      model: { id: 'gemini-pro-orchestrator-neon', display_name: 'Orchestrator (Neon)' },
      context_window: { context_window_size: 0 },
      terminal_width: 80,
    })
    assert.equal(stripAnsi(line), '🎼 Orchestrator (Neon)')
  })

  it('shows colored cycle_mode before context bar', () => {
    const cases = [
      ['accept-edits', '\x1b[38;2;95;215;95maccept-edits\x1b[0m'],
      ['auto', '\x1b[38;2;255;216;77mauto\x1b[0m'],
      ['plan', '\x1b[38;2;95;175;255mplan\x1b[0m'],
    ]

    for (const [mode, expectedAnsi] of cases) {
      const line = renderStatusLine({
        model: { display_name: 'Gemini 4 Neon (Medium)', effort: 'medium' },
        context_window: { context_window_size: 1_048_576, used_percentage: 20 },
        cycle_mode: mode,
        terminal_width: 90,
      })

      assert.ok(line.includes(expectedAnsi))
      const plain = stripAnsi(line)
      assert.ok(plain.endsWith(`${mode}  ███░░░░░░░░░░░ (20% of 1M)`))
      // 🔮 is a surrogate pair (length 2) and occupies 2 terminal columns, so plain.length === 90
      assert.equal(plain.length, 90)
    }
  })

  it('executes properly when invoked through a symlink', () => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'bline-symlink-test-'))
    try {
      const linkPath = path.join(tmpDir, 'bline-statusline.mjs')
      symlinkSync(path.join(REPO_ROOT, 'scripts', 'statusline.mjs'), linkPath)
      const output = execFileSync(linkPath, {
        input: JSON.stringify({
          model: { display_name: 'Gemini 4 Neon (High)', effort: 'high' },
          context_window: { context_window_size: 1_048_576, used_percentage: 25 },
          terminal_width: 70,
        }),
        encoding: 'utf8',
      })
      const plain = stripAnsi(output.trimEnd())
      assert.ok(plain.startsWith('🔮 Gemini 4 Neon (high)'))
      assert.ok(plain.endsWith('████░░░░░░░░░░ (25% of 1M)'))
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})

describe('ensureStatusline', () => {
  it('installs symlink and writes settings.json when statusLine is absent', () => {
    const homeDir = mkdtempSync(path.join(os.tmpdir(), 'bline-home-'))
    try {
      const result = ensureStatusline({ homeDir, pluginRoot: REPO_ROOT })
      assert.equal(result.installed, true)

      const symlinkPath = path.join(homeDir, '.gemini', 'antigravity-cli', 'bline-statusline.mjs')
      assert.equal(lstatSync(symlinkPath).isSymbolicLink(), true)
      assert.equal(readlinkSync(symlinkPath), path.join(REPO_ROOT, 'scripts', 'statusline.mjs'))

      const settingsPath = path.join(homeDir, '.gemini', 'antigravity-cli', 'settings.json')
      const settings = JSON.parse(readFileSync(settingsPath, 'utf8'))
      assert.deepEqual(settings.statusLine, {
        type: 'command',
        command: '~/.gemini/antigravity-cli/bline-statusline.mjs',
      })
    } finally {
      rmSync(homeDir, { recursive: true, force: true })
    }
  })

  it('preserves existing settings and skips overwriting custom statusLine', () => {
    const homeDir = mkdtempSync(path.join(os.tmpdir(), 'bline-home-'))
    try {
      const cliDir = path.join(homeDir, '.gemini', 'antigravity-cli')
      mkdirSync(cliDir, { recursive: true })
      const settingsPath = path.join(cliDir, 'settings.json')
      const initial = {
        theme: 'dark',
        statusLine: { type: 'command', command: '~/my-custom-statusline.sh' },
      }
      writeFileSync(settingsPath, JSON.stringify(initial, null, 2))

      const result = ensureStatusline({ homeDir, pluginRoot: REPO_ROOT })
      assert.equal(result.installed, false)
      assert.equal(result.reason, 'already-configured')

      const after = JSON.parse(readFileSync(settingsPath, 'utf8'))
      assert.deepEqual(after, initial)
    } finally {
      rmSync(homeDir, { recursive: true, force: true })
    }
  })

  it('respects statusLine.enabled === false', () => {
    const homeDir = mkdtempSync(path.join(os.tmpdir(), 'bline-home-'))
    try {
      const cliDir = path.join(homeDir, '.gemini', 'antigravity-cli')
      mkdirSync(cliDir, { recursive: true })
      const settingsPath = path.join(cliDir, 'settings.json')
      const initial = { statusLine: { enabled: false } }
      writeFileSync(settingsPath, JSON.stringify(initial, null, 2))

      const result = ensureStatusline({ homeDir, pluginRoot: REPO_ROOT })
      assert.equal(result.installed, false)
      assert.equal(result.reason, 'disabled')
    } finally {
      rmSync(homeDir, { recursive: true, force: true })
    }
  })

  it('updates stale symlink target when pluginRoot changes', () => {
    const homeDir = mkdtempSync(path.join(os.tmpdir(), 'bline-home-'))
    try {
      const cliDir = path.join(homeDir, '.gemini', 'antigravity-cli')
      mkdirSync(cliDir, { recursive: true })
      const symlinkPath = path.join(cliDir, 'bline-statusline.mjs')
      symlinkSync('/old/plugin/scripts/statusline.mjs', symlinkPath)

      const result = ensureStatusline({ homeDir, pluginRoot: REPO_ROOT })
      assert.equal(result.installed, true)
      assert.equal(readlinkSync(symlinkPath), path.join(REPO_ROOT, 'scripts', 'statusline.mjs'))
    } finally {
      rmSync(homeDir, { recursive: true, force: true })
    }
  })

  it('does not overwrite a regular file at symlinkPath', () => {
    const homeDir = mkdtempSync(path.join(os.tmpdir(), 'bline-home-'))
    try {
      const cliDir = path.join(homeDir, '.gemini', 'antigravity-cli')
      mkdirSync(cliDir, { recursive: true })
      const filePath = path.join(cliDir, 'bline-statusline.mjs')
      writeFileSync(filePath, 'user file')

      const result = ensureStatusline({ homeDir, pluginRoot: REPO_ROOT })
      assert.equal(result.installed, false)
      assert.equal(result.reason, 'non-symlink-exists')
      assert.equal(readFileSync(filePath, 'utf8'), 'user file')
    } finally {
      rmSync(homeDir, { recursive: true, force: true })
    }
  })
})
