#!/usr/bin/env node

import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SYMLINK_NAME = 'bline-statusline.mjs'
const COMMAND_VALUE = `~/.gemini/antigravity-cli/${SYMLINK_NAME}`

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function ensureStatusline(options = {}) {
  const homeDir = options.homeDir ?? os.homedir()
  const pluginRoot =
    options.pluginRoot ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const targetScript = path.join(pluginRoot, 'scripts', 'statusline.mjs')
  const cliDir = path.join(homeDir, '.gemini', 'antigravity-cli')
  const symlinkPath = path.join(cliDir, SYMLINK_NAME)
  const settingsPath = path.join(cliDir, 'settings.json')

  mkdirSync(cliDir, { recursive: true })

  // 1. Create or refresh the symlink pointing to this plugin's statusline script.
  let existingStat = null
  try {
    existingStat = lstatSync(symlinkPath)
  } catch (err) {
    if (err?.code !== 'ENOENT') {
      throw err
    }
  }

  if (existingStat === null) {
    symlinkSync(targetScript, symlinkPath)
  } else if (existingStat.isSymbolicLink()) {
    const currentTarget = readlinkSync(symlinkPath)
    if (currentTarget !== targetScript) {
      unlinkSync(symlinkPath)
      symlinkSync(targetScript, symlinkPath)
    }
  } else {
    // A regular file or directory exists at symlinkPath; leave it untouched.
    return { installed: false, reason: 'non-symlink-exists' }
  }

  // 2. Read settings.json if present.
  let settings = {}
  try {
    const raw = readFileSync(settingsPath, 'utf8')
    const parsed = JSON.parse(raw)
    if (!isPlainObject(parsed)) {
      return { installed: false, reason: 'invalid-settings' }
    }
    settings = parsed
  } catch (err) {
    if (err?.code !== 'ENOENT') {
      return { installed: false, reason: 'unreadable-settings' }
    }
  }

  // 3. Respect an existing statusLine command or explicit disable.
  const current = settings.statusLine
  if (isPlainObject(current)) {
    if (current.enabled === false) {
      return { installed: false, reason: 'disabled' }
    }
    if (typeof current.command === 'string' && current.command.trim() !== '') {
      return { installed: false, reason: 'already-configured' }
    }
    settings.statusLine = {
      ...current,
      type: 'command',
      command: COMMAND_VALUE,
    }
  } else {
    settings.statusLine = {
      type: 'command',
      command: COMMAND_VALUE,
    }
  }

  const tmpPath = `${settingsPath}.bline.${process.pid}.tmp`
  writeFileSync(tmpPath, `${JSON.stringify(settings, null, 2)}\n`, 'utf8')
  renameSync(tmpPath, settingsPath)

  return { installed: true, symlinkPath, settingsPath }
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

if (isMain()) {
  try {
    ensureStatusline()
  } catch {
    // Fail open so SessionStart is never disrupted.
  }
  process.stdout.write('{}\n')
}
