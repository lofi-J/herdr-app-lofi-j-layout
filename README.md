# Lofi-J — Herdr 레이아웃

[Herdr 앱](https://herdr.dev)용 레이아웃 · 테마 · 확장 기능 묶음입니다. [Agentee](https://github.com/abdh01h/herdr-agentee-theme) 를 바탕으로 만들었습니다.

- 왼쪽 사이드바: 날짜 · 초 단위 디지털 시계, Spaces, Agents
- 오른쪽 패널: Files · Agents · System(앱 · 프로젝트별 CPU · 메모리 %) · **Gitea**(열린 PR · 이슈) · **Worktrees**(git worktree 목록, 누르면 변경 파일과 diff. 검색, `<>` 로 `code` 열기, diff 안에서 `cmd+f`)
- 왼쪽 위 `⋯`: 왼쪽에 보일 영역(시계 · TODO · Spaces · Agents)을 체크로 고릅니다
- 오른쪽 위 `⋯`: 상단에 보일 아이콘을 체크로 고릅니다. 뺀 항목도 단축키로는 열립니다
- 탭 줄의 `+`: 터미널 · **Text editor**(새 탭에 빈 문서. 새 문서는 `~/Desktop` 에 저장하고, 형식 메뉴에서 JSON · Markdown · SQL 등을 고르면 색이 입혀집니다. JSON 은 `Pretty` 로 정렬하고, `Tab` 메뉴에서 들여쓰기 2 · 4 · 6칸을 고릅니다. JSON 과 코드는 이미 쓴 줄도 바뀌고, Markdown · YAML · 일반 글은 Tab 키만 바뀝니다. 탭을 우클릭하면 파일 이름을 바꿀 수 있습니다) · agent 중에서 골라 새 탭을 엽니다
- 테마: Ghostty `Dark Modern` 색 (`themes/lofi-j.json`)
- 색상만 다른 `lofi-j-amber`: [Amber Phosphor](https://github.com/vtinev/herdr-setup) 의 호박색. `herdr-app do layout.switch --name lofi-j-amber` 또는 `ctrl+shift+l` 로 바꿉니다
- 단축키: `cmd` 는 분할된 칸, `cmd+shift` 는 탭과 패널을 다룹니다 (아래 표)

## 설치 전에 준비할 것

| 무엇 | 필요한 곳 | 준비 방법 |
|---|---|---|
| **Herdr 앱** (데스크톱 앱. 터미널용 `herdr` TUI 가 아닙니다) | 전부 | https://herdr.dev/download 에서 설치하고 **한 번 실행**합니다 |
| `python3` | 설치 스크립트 | macOS 에는 보통 들어 있습니다 |
| **Gitea CLI `gt`** 2.1 이상 | Gitea 패널 | https://gitea.com/gitea/cli 에서 받아 PATH 에 넣습니다 (`gt --version`) |
| **Gitea access token** | Gitea 패널 | Gitea → 설정 → 애플리케이션 → 토큰 생성. 권한은 `read:repository`, `read:issue` 면 됩니다 |
| **`gt auth login`** | Gitea 패널 | 터미널에서 `gt auth login` → Gitea 주소와 위 토큰을 넣습니다 (`gt auth status` 로 확인) |
| 저장소 `origin` 이 그 Gitea | Gitea 패널 | `git remote get-url origin` |
| `code` 명령 (선택) | Worktrees 의 `<>` 버튼 | VS Code 명령 팔레트 → `Shell Command: Install 'code' command in PATH`. Cursor 가 `code` 를 차지했으면 Cursor 가 열립니다 |
| Node.js (선택) | Agents 패널의 토큰 수 | 없으면 그 숫자만 비어 보입니다 |
| 글꼴 (선택) | 모양 | Anthropic Mono Web · Anthropic Sans Text. 없으면 설치 스크립트가 기본 글꼴로 바꿉니다 |

토큰은 `gt` 가 보관합니다. Lofi-J 의 어떤 파일도 토큰을 읽거나 저장하지 않으며, agent 에게 토큰을 알려 줄 필요도 없습니다.

## 설치: agent 에게 맡기기 (권장)

Claude Code 같은 코딩 agent 에 아래를 그대로 붙여 넣습니다.

```text
Read ~/.config/herdr-app/AGENTS.md, then install the Lofi-J Herdr layout from https://github.com/lofi-J/herdr-app-lofi-j-layout.
Follow its AGENT_INSTALL.md: check the prerequisites first (Herdr app, python3,
Gitea CLI `gt` and its `gt auth login`) and tell me what is missing, then run
install.sh and report what changed.
```

## 설치: 직접 하기

```sh
git clone https://github.com/lofi-J/herdr-app-lofi-j-layout.git herdr-lofi-j
sh herdr-lofi-j/install.sh
```

스크립트가 바꾸는 파일은 모두 `*.bak-<시각>` 으로 백업합니다. 이미 쓰고 있는 단축키는 덮어쓰지 않고 목록으로 알려 줍니다. 마지막에 레이아웃을 lofi-j 로 바꾸고, 빠진 준비물이 있으면 "still to do" 로 알려 줍니다.

## 선택: Cursor CLI 를 AGENTS 에 표시하기

Cursor CLI(`agent`)는 상태를 터미널에 알리지 않아 AGENTS 에 뜨지 않습니다. 아래를 실행하면 Cursor hook 이 대신 알려 줍니다.

```sh
sh herdr-lofi-j/extras/cursor/install.sh            # 추가 (되돌리기: --remove)
```

`~/.cursor/hooks.json` 에 추가만 하고 기존 hook 은 그대로 둡니다. 이미 켜 둔 Cursor CLI 는 다시 시작해야 합니다. 명령 승인을 기다리는 동안에도 작업 중으로 보입니다.

## 선택: Claude 한도 사용률을 Agents 패널에 표시하기

Agents 패널의 LIMITS 는 5시간 · 주간 한도 사용률을 막대로 보여 줍니다. Claude Code 는 이 값을 status line 명령에만 넘겨주므로(Claude 구독 로그인일 때, 첫 응답 뒤부터) 거기서 받아 둡니다.

```sh
cp herdr-lofi-j/extras/claude/lofi-j-limits.py ~/.claude/
```

쓰고 있는 status line 스크립트에서 입력을 읽은 바로 다음에 한 줄을 넣습니다.

```sh
input=$(cat)
printf '%s' "$input" | python3 -I ~/.claude/lofi-j-limits.py
```

status line 이 없으면 `~/.claude/settings.json` 에 `"statusLine": { "type": "command", "command": "python3 -I ~/.claude/lofi-j-limits.py" }` 를 넣습니다. 사용률과 초기화 시각만 `~/.claude/lofi-j-layout/limits.json` 에 저장합니다.

## 단축키 (lofi-j 레이아웃에서만)

| 키 | 동작 |
|---|---|
| `cmd+]` · `cmd+[` · `cmd+1~9` | 다음 · 이전 · 번호로 분할된 칸 이동 |
| `cmd+shift+]` · `cmd+shift+[` · `cmd+shift+1~9` | 다음 · 이전 · 번호로 탭 이동 |
| `cmd+\` · `cmd+shift+\` | 오른쪽 · 아래로 분할 |
| `cmd+w` | 지금 칸 닫기 (마지막 칸이면 탭). agent 가 있으면 확인 |
| `cmd+shift+w` | 탭 닫기. agent 가 있으면 확인 |
| `cmd+e` | Text editor 를 새 탭으로 열기 |
| `cmd+shift+e` · `a` · `y` · `i` · `o` | Files · Agents · System · Gitea · Worktrees 패널 |
| `cmd+shift+b` | 작업 상태판 (포커스한 터미널의 프로젝트(git 저장소) 상태판 `~/.claude/lofi-j-layout/<프로젝트 이름>/board.md` 를 읽어 보여 줍니다. 검색에서 "상태판"으로도 열립니다. 열린 상태에서 `cmd+enter` 또는 `전체 보기` 버튼으로 창 전체 크기를 켜고 끕니다) |

## 되돌리기

`ctrl+shift+l` 로 다른 레이아웃으로 돌아갈 수 있습니다. 완전히 지우는 방법은 [AGENT_INSTALL.md](AGENT_INSTALL.md) 의 Rollback 에 있습니다.

## 유지보수

이 컴퓨터의 lofi-j 를 고친 뒤 `sh scripts/export.sh` 로 이 저장소에 옮깁니다. 이 스크립트는 레이아웃 · 테마 · `mods/lofi-j-*` · lofi-j 단축키만 복사하고, 개인 설정(`settings.json`, `shared.json`, `layouts/.state`)과 TODO(`data/lofi-j-todo/todos.json`)는 복사하지 않습니다.

라이선스: Apache 2.0 ([LICENSE](LICENSE), [NOTICE](NOTICE)).
