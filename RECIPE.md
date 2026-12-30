# Lofi-J

A calm grey workspace for running coding agents next to a Gitea repo: Agentee's
sidebar, tab strip and tool panel in Ghostty's Dark Modern colours, a digital
date-and-seconds clock above the spaces, and a Gitea panel that lists the open
pull requests and issues of the repo you are in.

<!-- preview.png: take it on a public or dummy repo, never on private PRs. -->

## What you see

Left to right: sidebar 256px, work area, tool panel 360px (min 260, max 760).
Fonts: `Anthropic Mono Web` 13 for terminals and code, `Anthropic Sans Text`
13 for the interface (Herdr's defaults when missing).

1. **Sidebar** (`chrome` `#181818`), top to bottom:
   - brand bar 40px: the logo (`mods/lofi-j-chrome/logo.png`, 16px, radius 4: the
     size of Herdr's own in its default layout) and **Lofi-J**, search and `⋯`;
   - clock 28px: `2026.12.24 木` at the left, 12px in `muted`; `11:38:02` at the
     right in `accent`, seven-segment digits 11×17px drawn with boxes, unlit
     segments at 8%. Under 220px only the time shows,
     and nothing on the folded sidebar;
   - TODO (weight 7): header with `TODO` as a button, the open count and `완료 N개 지우기` when some
     are done; an input (Enter adds, newest first); rows of a 14px checkbox,
     the wrapping text (click to edit: Enter or leaving saves, Esc cancels) and
     `×`. Done rows go last, `dim` with a `done` check. On the narrow rail: a
     check and the open count. Clicking `TODO` folds the block to that word
     alone (28px) and back to the size it had;
   - SPACES and AGENTS (weight 10 each), Agentee's lists. SPACES and AGENTS are
     min 90px, TODO 28px (under 60px it shows folded); drag a line between them to change the split (it
     turns `accent` under the pointer); a list longer than its part scrolls.
     An AGENTS row is the agent's icon, the session's name (its space in the
     tooltip), the time since it changed and its state. Only programs that report
     a status (OSC 7501) show; `extras/cursor` adds Cursor CLI with its hooks;
     Under it, its sub-agents: those in terminals (`hc run`) and Claude Code's own
     (`subagents.js`: task (170px at most, always one line), model, time, spinner / check / ring; finished ones stay five
     minutes, three at most). The terminal is found by `HC_TERMINAL_ID`, not guessed. Claude Code's own have
     no terminal, so a click opens `lofi-j-subagent`: a dialog that follows its log
     (the task, what it says, tool calls and results), with `Go to parent`.
   - `⋯` at the right end of the brand bar: a dropdown (200px) of these sections
     (Clock, TODO, Spaces, Agents), ticked ones show, unticked ones are hidden
     and the rest take their room. Not there while the sidebar is narrow;
   - footer 40px: theme settings, Herdr settings, machines, keys.
2. **Tab strip** 31px: work tabs (spinner while an agent works), `+` (a menu:
   Terminal, Text editor (`cmd-e`), agents, spaces, worktrees; Text editor is a tab with only
   `lofi-j-editor`, on an empty document that the first opened file replaces,
   new documents save to `~/Desktop`, and the editor's Format menu (JSON, Markdown,
   SQL, YAML…) picks the highlighting and the extension proposed when saving. `Tab 2/4/6`
   sets the indent (a file's own is detected) and lays JSON out again, as `Pretty`
   does (`json.js`: only whitespace changes; invalid JSON is left alone). Code moves
   its levels (`indent.js`), but is left alone with a notice when its indents are
   uneven or text may run over lines; Markdown, YAML and text only change Tab.
   Right-click a tab: Rename file (on disk too, never over another file). The tab is
   named after its file until someone names it, and a restart reopens its files at
   the paths they have now. Saved/Renamed show as a 0.6 s toast; not in
   another machine's space), and at
   the right Files, Agents, System, **Gitea** (pull-request icon),
   **Worktrees** (layers icon) and `⋯`. `⋯` opens a dropdown (220px) of
   those five, each with a tick, its icon, name and keys: an unticked one has no
   button in the strip. Its keys still work. The menu stays open while ticking,
   and the choice is kept across restarts.
3. **Work area**: the active tab's terminals, split as the person splits them.
4. **Tool panel**, a stack: Files, Agents, System, Gitea, Worktrees.
   - **System** starts with **Top apps**: eight rows and the rest summed, each with
     a CPU and a memory bar and percent of the whole machine. The headings pick the
     order; a click on a row opens its processes. An app's helpers count as the
     app, dev tools as the git folder they run in, the OS's own as `macOS`
     Icons, 16px: an app's own (taken from its .app with `plutil` and `sips` into
     `data/lofi-j-system/icons/`, never exported), an agent's logo from Herdr's
     `icons/`, Herdr's Next.js logo for a
     project running `next-server`, a folder in `accent` for any other project, a chip for the system, a
     terminal for other tools (`apps.js`, which has no herdr imports, so node can run it).
   - **Gitea**: header 30px with a status dot, `Gitea`, `owner/repo`,
     `updated HH:MM` and a **refresh** button (green `#23d18b` text and icon on
     a 10% green tint, 20% on hover; its icon is a turning spinner while it
     reads, with no other loading text). A search box takes a number (`1978`,
     `#1978`): listed cards are filtered as you type, and a number not listed
     (closed, merged, or past the first 30) is asked of the server, shown with a
     `Merged` / `Closed` chip; Esc or `×` clears it. Then PULL REQUESTS and ISSUES, each a title
     button with a count (a click folds the section to that line and back, kept
     across restarts), as cards (`raised` `#2b2b2b`, radius 6, padding 8):
     - PR: `#1973` medium `#d0d0d0`, a state chip (10px, light 300, 1px
       border, 14px line): `Review` blue, `Approved` green, `Changes requested`
       red, `Conflict` red, `Draft` grey; age at the right (`2h`, `8d`); the
       title wrapping; the author (profile picture + name, as below) and the head branch in 11px grey; labels as a dot in
       the label's Gitea colour plus its name.
     - Issue: number, age, title, labels and milestone.
     - Assignees (PR and issue), after the number / state chip: a 14px round
       profile picture and the name in 11px `#d0d0d0`, 8px between people;
       the person icon on a `selected` circle until the picture is on disk.
   - **Worktrees**: header as Gitea's; a search box (every typed word must be in
     the branch, folder path or last commit; the count shows `1/2`; `×`
     clears it); a card per git worktree of the focused
     repo, the main one first, then by last commit: branch, `기본` / `현재` /
     `잠김` chips, age, last commit, `변경 N` (uncommitted files, `ansi3`),
     `↑` / `↓` commits against the main worktree, folder, and a `<>` button that opens the
     folder with the `code` command (not for another machine's). A click opens a dialog
     (88% of the window): CHANGES at the left (340px: A/M/D, name, folder, +/−),
     the picked file's diff at the right (old and new line numbers, tinted
     rows). `커밋 안 한 변경` / `브랜치 전체` choose what it compares with: the last
     commit, or where the branch left the main worktree's. With nothing
     uncommitted it opens on the second. A click on a file
     also copies its full path (`경로 복사됨` for 1.5 s), to paste to an agent; up /
     down (`k` / `j`) only pick, Esc
     closes. A box over the files filters them by path (up / down pick among
     those left). `cmd-f`, or the magnifier over the diff, opens a find bar for
     the shown diff: matches tinted `ansi3`, the current one solid, `1/4`, Enter
     or down for the next, up for the previous, `×` closes the bar; it stays for
     the next file picked. Esc in a search box only takes the keyboard out of it,
     the text stays; the next Esc closes the dialog. `<>` in the header opens the worktree in `code`, the one over the
     diff opens that file there (`code <worktree> --goto <file>`); it follows saves and commits at once (`watchFolder`
     on the worktree and its git folder, git-ignored paths skipped), and reads
     every 5 s where it can't watch.
5. **Status bar** 24px: Agentee's.

Theme `lofi-j`: canvas/chrome `#181818`, surface `#1f1f1f`, raised `#2b2b2b`,
hover `#2a2d2e`, selected `#37373d`, border `#333333`, muted `#d0d0d0`, dim
`#a6a6a6`, accent `#4daafc`, working `#3b8eea`, blocked `#f14c4c`, done
`#23d18b`; terminal `#cccccc` on `#1f1f1f` with Dark Modern's 16 ANSI colours.

## How it behaves

- **Clock** redraws every second; the weekday is 日月火水木金土.
- **Gitea** reads only while its panel shows: on opening, when the focused
  terminal moves to another folder, every 60 s, and on refresh. A card click
  opens it in the browser at the origin remote's web address (Gitea's API may
  answer with an internal one). Errors say what to do: install `gt`, or
  `gt auth login`.
- **Closing**: `cmd-w` closes the focused split pane, the tab when it is the
  last; `cmd-shift-w` the whole tab. A pane or tab with an agent asks first
  (Herdr's `confirm` dialog); plain shells close at once.
- **`lofi-j-amber`**: the same layout and keys with `themes/lofi-j-amber.json`. A
  change to the layout or its keys goes in both; the mods are shared.
- **Keys** (section `layout:lofi-j`): `cmd-]`/`[`/`1..9` split panes,
  `cmd-shift-]`/`[`/`1..9` tabs, `cmd-\` / `cmd-shift-\` split right / down,
  `cmd-shift-b` the board (`lofi-j-board`: a dialog that renders
  `~/.claude/lofi-j-layout/<project>/board.md` and reads it again every second; `프롬프트 복사` copies
  the rules for other sessions to keep it, `prompt.js`; also in the
  command palette). The file is the person's and isn't exported.
  `cmd-enter` or `전체 보기` switches it to the whole window: the overlay is always
  window-sized and frameless, and the mod draws the dialog itself, so `cmd-shift-b`
  still closes it. Colours: `lofi-j-chrome` gives Base gray fills (`accent`: table head, code) and
  the theme's blue (`primary`: links, ticks).
  Agents' LIMITS card reads `~/.claude/lofi-j-layout/limits.json`, written by
  `extras/claude/lofi-j-limits.py` from Claude Code's status line input; blue bars,
  the theme's `blocked` colour from 80%, "—" once a window's reset has passed.
  `cmd-shift-e`/`a`/`y`/`i`/`o` Files/Agents/System/Gitea/Worktrees. The Git dialog (`lofi-j-git`) has no
  button or key; Files' `branches…` and Blame open it.

## Built from

- `layouts/lofi-j.json`: Agentee's tree (`root` row → `sidebar` column,
  `work` column with `tabs`, `work-body` row of `main` + `panel` →
  `panel-body` stack, `status`), plus the `clock` block between `brand` and
  the lists, a `lists` column (weight 20) around `todo`, `spaces` and `agents`, and
  `panel-gitea` and `panel-worktrees` in the stack. Only `lists` is `resizable`; `sidebar` is not, so
  the brand bar, clock and footer keep their heights. `lists` draws the line,
  not `lofi-j-agents-list`. `brand` props `{role, title}`.
- Mods: Agentee's 13 renamed `lofi-j-*`; new `lofi-j-clock`, `lofi-j-todo`, `lofi-j-gitea`, `lofi-j-tools-menu` and
  `lofi-j-worktrees` (one mod for the panel and, with `props.path`, the dialog;
  `tree.js` holds the git reads and has no herdr imports, so node can run it).
- `lofi-j-todo` keeps its items in `data/lofi-j-todo/todos.json` in the Herdr
  home: `{ version, items: [{ id, text, done, created, done_at }] }`. Not under
  `mods/`, so an install never replaces it and the export never copies it. Each
  change is applied to the file as it is now (`store.js`), and the folder is
  watched, so several windows and outside edits agree. A file it can't read is
  reported and left alone.
- `lofi-j-tabs` takes key commands through `nextCommand()`: `files`,
  `agents`, `system`, `gitea`, `worktrees`, `editor`, `pane-next`,
  `pane-prev`, `pane-1..9`, `close`, `close-tab`. It is always shown, which
  is why the commands live there. Its `TOOLS` list makes the buttons and is
  passed to `lofi-j-tools-menu`, the `⋯` dropdown; the unticked ones are in
  shared `lofi-j.tabs.hidden`. A new tool panel needs a line in `TOOLS`.
- `lofi-j-chrome`'s `⋯` opens the same mod with `{ sections: "sidebar" }`: it
  lists every block under that column in the layout except `lofi-j-chrome`'s
  own, and runs `layout.hide` / `layout.show` (Herdr keeps that). A block added
  to the sidebar is listed by itself, named from its id, or from its
  `props.title` in the layout.
- `lofi-j-gitea` uses `exec` for `git rev-parse`, `git remote get-url`,
  `gt pr list --json …`, `gt issue list --json …`, for a searched number
  `gt api repos/{owner}/{repo}/issues/N` (PRs share the numbers; `pull_request`
  tells) and `gt pr|issue view N --json …`, `gt api
  repos/{owner}/{repo}/assignees` (avatar_url per login; `gt api users/<login>` for an author
  not in it), `curl` (each picture
  once, to `data/lofi-j-gitea/avatars/<host>-<login>.png`) and `open`.
  Pictures go under `data/`, not `mods/`: a file saved under `mods/` reloads it.
  `image()` / `AvatarImage` draw only files inside the Herdr home.
- Shared state and settings keep Agentee's names (`agentee.*`,
  `agentee-settings.json`).

## Watch out

- `line_height(14)` is a multiplier: use `"14px"`.
- `rounded_full().overflow_hidden()` on the `Avatar` does not clip the picture:
  put `rounded_full()` on the `AvatarImage` too.
- A bare `#123abc` colour plus two hex digits (`1a`, `33`) is how the refresh
  tint is made.
- `gt … --json` can print "more results available" after the array; parse
  from the first `[` to the last `]`.
- The layout's `theme` loses to a theme picked before; `app.theme lofi-j`
  sets the pick.
- `<mod>.<command>` reaches only shown copies; a hidden stack child gets none.
- Esc in a dialog is the app's before `on_key_down` sees it: a search box in one
  needs its own `cx.bind_keys` escape with a `key_context` around the input.
- `image()` shrinks a big picture roughly: `logo.png` is 32px, twice its 16px.
- Split pane order is the app's pane order, not screen position.

## Done when

1. `herdr-app check` passes for every `mods/lofi-j-*`.
2. `herdr-app status` shows `"layout": "lofi-j"`, `"errors": []`.
3. The clock shows `YYYY.MM.DD 曜` and seconds that change.
4. In a Gitea repo with `gt` logged in, `cmd-shift-i` lists the open PRs and
   issues, and a click opens one in the browser.
5. Without `gt`, the Gitea panel shows the install message instead of a list.
6. `cmd-w` on a tab running an agent opens the confirm dialog.
