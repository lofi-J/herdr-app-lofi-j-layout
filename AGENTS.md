# AGENTS.md — Lofi-J Herdr layout

This repository is a Herdr **layout bundle** (layout + theme + mods), laid out
like a Herdr home: `layouts/`, `themes/`, `mods/`, plus `keys.snippet.json`.

- **Installing it on a machine:** read `AGENT_INSTALL.md` and follow it. Check
  the prerequisites first (Herdr app, `python3`, Gitea CLI `gt` with
  `gt auth login`) and tell the person what is missing, then `sh install.sh`.
- **Changing it:** `RECIPE.md` describes what it is and how it is built. Edit
  the installed copy in `~/.config/herdr-app`, run `herdr-app check` on each
  changed mod and look at a real window (`herdr-app shot`), then
  `sh scripts/export.sh` to bring the files here.
- Never put a token, host name, user name or screenshot of private PRs and
  issues in this repository. `gt` owns the token.
- Do not edit Herdr's shipped mods or `frame/`; the `lofi-j-*` mods are the
  editable copies.
