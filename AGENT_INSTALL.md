# Agent install brief — Lofi-J Herdr layout

You are installing the **Lofi-J** layout (layout + theme + mods) into the
person's Herdr app. Do it end to end, then report exactly what changed. Do not
touch Herdr settings you were not asked about and delete nothing you did not
create.

Herdr home: `$HERDR_APP_HOME`, else `$XDG_CONFIG_HOME/herdr-app`, else
`~/.config/herdr-app`. Read its `AGENTS.md` first: it is the app's own manual
and wins over this file where they differ.

## 0. Before anything: check the prerequisites

Check each one and tell the person what is missing **before** installing.
Never ask for, print or store their token: they set it up themselves.

| Needed for | What | How to check |
|---|---|---|
| everything | **Herdr app** (the desktop app, not the Herdr TUI `herdr`), opened once | `command -v herdr-app`, and `<home>/AGENTS.md` exists |
| the installer | `python3` | `command -v python3` |
| Gitea panel | **Gitea CLI `gt`** 2.1+ on PATH (https://gitea.com/gitea/cli) | `gt --version` |
| Gitea panel | **`gt` logged in**: `gt auth login` with the Gitea URL and a personal **access token** (Gitea → Settings → Applications → Generate token; scopes `read:repository`, `read:issue`) | `gt auth status` |
| Gitea panel | the repo's `origin` remote points at that Gitea | `git remote get-url origin` in the repo |
| Agents panel tokens | Node.js (optional) | `command -v node` |
| look (optional) | the fonts in `layouts/lofi-j.json` (`font`, `ui_font`) | the installer checks and falls back |

If `gt` is missing or not logged in, the install still works: say that the
Gitea panel will show a setup message until the person runs `gt auth login`.
If the Herdr app is missing, stop and point to https://herdr.dev/download.

## 1. Install

```sh
git clone https://github.com/lofi-J/herdr-app-lofi-j-layout.git herdr-lofi-j   # or download and unpack it
sh herdr-lofi-j/install.sh
```

Read `install.sh` before running it. It:

- backs up what it replaces as `*.bak-<time>`,
- copies `layouts/lofi-j.json` + `.svg`, `themes/lofi-j.json`, the same three for
  `lofi-j-amber` (the same layout in amber) and every `mods/lofi-j-*`,
- drops `font` / `ui_font` the machine lacks (Herdr's defaults apply),
- merges `keys.snippet.json` into `keys.json` **without replacing** a key the
  person already uses (it lists the ones it kept),
- runs `herdr-app check` on every mod, then `layout.switch lofi-j` and
  `app.theme lofi-j`.

Options: `HERDR_APP_HOME=<path>`, `NO_SWITCH=1`.

If a name is taken by something that is not an earlier Lofi-J (a different
`layouts/lofi-j.json` or `mods/lofi-j-*`), stop and ask: the Herdr manual says
never overwrite another layout; rename instead.

Optional, only if the person uses Cursor CLI and says yes: it writes outside the
Herdr home. `sh herdr-lofi-j/extras/cursor/install.sh` adds hooks to
`~/.cursor/hooks.json` (backed up, other hooks kept) so Cursor CLI shows up in
AGENTS. `--remove` undoes it.

## 2. Check the result

```sh
herdr-app status            # expect "layout": "lofi-j" and "errors": []
herdr-app shot /tmp/lofi-j.png
```

Then open the Gitea panel (`cmd-shift-i`, or the pull-request icon at the top
right) with a terminal focused inside a Gitea repo: it should list open PRs
and issues. Do not claim it works unless you saw it.

## 3. Report

- the Herdr home used and the backups made,
- prerequisites missing (gt, login, node, fonts) and what the person must do,
- mods installed and the `check` result,
- keys kept because the person already uses them,
- whether the layout was switched.

## What the mods do (tell the person before installing)

- `lofi-j-gitea` runs `gt pr list` / `gt issue list` (read-only) in the focused
  terminal's repo, every 60 s while its panel is open, and looks a searched number
  up with `gt api` / `gt pr view` / `gt issue view` (read-only); a click runs `open <url>`.
  For assignees it runs `gt api repos/{owner}/{repo}/assignees` once per repo and
  downloads each person's picture once with `curl` into
  `<home>/data/lofi-j-gitea/avatars/`. It never sees the token: `gt` keeps it.
- `lofi-j-todo` keeps the person's todos in `<home>/data/lofi-j-todo/todos.json`,
  on this machine only. Installing or updating never touches that file.
- `lofi-j-worktrees` runs read-only `git` (`worktree list`, `status`, `log`, `diff`)
  in the focused repo's worktrees while its panel or dialog is open.
- `lofi-j-agents` reads `~/.claude/projects/**` and `~/.codex/sessions/**`
  with Node to count tokens, locally.
- `lofi-j-git`, `-status`, `-spaces`, `-explorer` run read-only `git`
  (and `git fetch` only when its button is pressed). `-explorer` / `-editor`
  read and save the files the person opens.
- `lofi-j-system` runs the OS's own commands for CPU / memory / disk, and `ps`,
  `lsof` and `git rev-parse` to group processes by app and project (not on Windows). On macOS
  it copies the icons of the apps it lists into the Herdr home's `data/lofi-j-system/icons/`.
- `lofi-j-agents-list` reads Claude Code's session and sub-agent records in
  `~/.claude` every 3 seconds, and with `ps` only the `HC_TERMINAL_ID` of those
  processes, to list running sub-agents. `lofi-j-subagent` shows one's log when
  its row is clicked, read only. Nothing leaves the computer.
- `lofi-j-board` only reads, for the focused terminal's git repository (found with `git rev-parse`), `~/.claude/lofi-j-layout/<project>/board.md` (Markdown, written
  by the person or their agent). Create it if they want the board.
- `lofi-j-settings` stores its settings in `<home>/agentee-settings.json`
  (shared with Agentee, which these mods come from). Its update check is off
  by default here: it checks Agentee's repository, not this one.

## Rollback

Restore the `*.bak-<time>` copies, delete `layouts/lofi-j.*`,
`layouts/lofi-j-amber.*`, `themes/lofi-j.json`, `themes/lofi-j-amber.json` and
`mods/lofi-j-*`, remove the `layout:lofi-j`, `layout:lofi-j-amber` and
`mod:lofi-j-editor` sections from `keys.json`, and `ctrl-shift-l` to another
layout. The todos stay in `data/lofi-j-todo/`; delete that folder only if the
person asks.
