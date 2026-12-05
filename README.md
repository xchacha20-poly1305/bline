# bline

A status line plugin for Claude Code and Antigravity CLI that puts the model, its reasoning effort and the context window fill on the line under the prompt:

```
🐱 opus-5-5⚡ (medium)                                      ██░░░░░░░░░░░░ (15% of 1M)
```

- **Model**, left: colored and marked by family — mythos 🐉 red, fable 📖 gold, opus 🐱 blue, sonnet 🎵 pink, haiku 🥺 green; on Antigravity also orchestrator 🎼 purple, neon ✨ cyan, argon 🫧 ice blue, carbon 💎 silver, hydrogen 💧 sky blue, pro 🌟 periwinkle, flash ⚡ yellow, and generic gemini ✦ blue; any other model in the default color with no mark. A leading `claude-` / `Claude ` is dropped, and trailing effort parentheses from Antigravity display names (e.g. `(Medium)`) are stripped while keeping variant names such as `Orchestrator (Neon)`. On Claude Code, `⚡` follows the model while fast mode (`fastMode`) is on.
- **Effort**, in brackets: ultra, ultracode and max in rainbow colors, xhigh red, high orange, medium yellow, low green, any other value blue.
- **Context window**, right: a 14-cell bar and the share used, green under 50%, yellow under 80%, red from 80%, where `🈵` shows before the bar. On Antigravity, active `cycle_mode` is shown before the bar (`accept-edits` green, `auto` yellow, `plan` blue).

On Claude Code, each part is clickable: the model runs `/model`, the effort `/effort`, and the context bar `/usage`, the Usage tab of `/status`. A click during a turn runs once the turn ends.

![Screenshot](./assets/screenshot.png)

## Install

### Claude Code

From [agent-plugins](https://github.com/xchacha20-poly1305/agent-plugins):

```shell
claude plugin marketplace add https://github.com/xchacha20-poly1305/agent-plugins.git
claude plugin install bline@anrong-plugins
```

### Antigravity CLI

```shell
agy plugin install https://github.com/xchacha20-poly1305/bline
```

Or install from a local clone:

```shell
agy plugin install ./bline
```

#### How the Antigravity auto-install hack works

Antigravity plugins cannot declare a `statusLine` directly in `plugin.json`, so `bline` installs itself via a `SessionStart` lifecycle hook (`hooks.json` → `scripts/ensure-statusline.mjs`):

1. When a session starts, the hook creates (or refreshes) a symlink at `~/.gemini/antigravity-cli/bline-statusline.mjs` pointing to `<plugin-root>/scripts/statusline.mjs`. If a regular file already exists at that path, it is left untouched.
2. It reads `~/.gemini/antigravity-cli/settings.json`. Only when `statusLine.command` is unset (and `statusLine.enabled` is not `false`) does it write:
   ```json
   {
     "statusLine": {
       "type": "command",
       "command": "~/.gemini/antigravity-cli/bline-statusline.mjs"
     }
   }
   ```
   If you already have a custom `statusLine.command` configured, or disabled the status line with `/statusline disable`, the hook silently skips without overwriting your settings.

Because the hook runs on `SessionStart`, the custom status line takes effect once Antigravity reloads settings (typically on the next session).

#### Uninstall (Antigravity CLI)

Because the plugin writes a symlink and a `statusLine` entry outside the plugin directory, uninstalling requires cleaning up both after removing the plugin:

1. Uninstall the plugin:
   ```shell
   agy plugin uninstall bline
   ```
2. Remove the `statusLine` configuration by running `/statusline delete` inside Antigravity CLI (or manually deleting the `"statusLine"` block from `~/.gemini/antigravity-cli/settings.json`).
3. Remove the symlink:
   ```shell
   rm -f ~/.gemini/antigravity-cli/bline-statusline.mjs
   ```

## License

MIT
