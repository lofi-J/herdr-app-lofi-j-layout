// Where a project's board is, and what to paste into a session so it can use it.
// `root` is ~/.claude/lofi-j-layout on this computer. No format: the person says
// what goes in. No Herdr imports, so node can run it.

// Prints the board's path for folder $1 (else the current one). The project is the
// git repository, a worktree counting as the one it came from; else the folder.
// The dialog and the prompt run this same script, so they can't disagree.
export const FIND = String.raw`d="$1"; [ -n "$d" ] || d=$PWD
c=$(git -C "$d" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)
case "$c" in */.git) r=$(dirname "$c");; *) r=$(git -C "$d" rev-parse --show-toplevel 2>/dev/null) || r=$d;; esac
n=$(basename "$r" | sed 's/^\.*//')
echo "$HOME/.claude/lofi-j-layout/$([ -n "$n" ] && [ "$n" != / ] && echo "$n" || echo default)/board.md"`;

export const prompt = (root) => `# 작업 상태판 안내

상태판은 프로젝트마다 하나씩 있는 Markdown 파일입니다. 여기서 프로젝트는 작업 폴더의 git 저장소입니다 (worktree 는 원래 저장소, git 이 아니면 작업 폴더). Herdr 의 workspace(space) 이름과는 상관없습니다.

파일: ${root}/<프로젝트 이름>/board.md

내 파일 경로는 작업 중인 폴더에서 이 명령으로 확인합니다.

\`\`\`sh
${FIND}
\`\`\`

사용자는 Herdr 의 dialog(cmd+shift+b)에서 포커스한 터미널의 프로젝트 파일을 렌더해 봅니다. 저장하면 1초 안에 화면에 반영됩니다.

- 정해진 형식은 없습니다. 무엇을 어떤 모양으로 적을지는 사용자가 그때그때 지시합니다. 지시가 없으면 쓰지 않습니다.
- 경로는 위 명령이 알려 주는 대로 씁니다. 되묻거나, space 를 옮기자고 제안하지 않습니다.
- 내 프로젝트의 파일만 씁니다. 폴더나 파일이 없으면 만듭니다.
- 다른 세션도 쓰는 파일이니 고치기 직전에 다시 읽고, 전체를 새로 쓰지 말고 필요한 부분만 바꿉니다.
- 지시받지 않은 다른 내용은 고치거나 지우지 않습니다.
- 토큰 · 비밀번호 · 고객 정보는 적지 않습니다.
`;
