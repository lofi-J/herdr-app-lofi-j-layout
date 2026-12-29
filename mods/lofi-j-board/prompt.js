// Where a workspace's board is, and what to paste into a session so it can use it.
// `root` is ~/.claude/lofi-j-layout on this computer. No format: the person says
// what goes in. No Herdr imports, so node can run it.

// A space's name as a folder name. The command in the prompt does the same.
export const folder = (name) => String(name ?? "").replace(/[\/\\:]/g, "-").replace(/^\.+/, "") || "default";

export const boardPath = (root, space) => `${root}/${folder(space)}/board.md`;

const FIND = String.raw`herdr-app ls | python3 -c 'import json,os,re,sys
t = os.environ["HC_TERMINAL_ID"]
name = next(s["name"] for s in json.load(sys.stdin)["spaces"] if "\"terminal\": \"%s\"" % t in json.dumps(s))
print(os.path.expanduser("~/.claude/lofi-j-layout/%s/board.md" % (re.sub(r"[/\\:]", "-", name).lstrip(".") or "default")))'`;

export const prompt = (root) => `# 작업 상태판 안내

상태판은 Herdr workspace(space)마다 하나씩 있는 Markdown 파일입니다.

파일: ${root}/<workspace 이름>/board.md

내 workspace 의 파일 경로는 이 명령으로 확인합니다.

\`\`\`sh
${FIND}
\`\`\`

사용자는 Herdr 의 dialog(cmd+shift+b)에서 지금 workspace 의 파일을 렌더해 봅니다. 저장하면 1초 안에 화면에 반영됩니다.

- 정해진 형식은 없습니다. 무엇을 어떤 모양으로 적을지는 사용자가 그때그때 지시합니다. 지시가 없으면 쓰지 않습니다.
- 내 workspace 의 파일만 씁니다. 폴더나 파일이 없으면 만듭니다.
- 같은 workspace 의 다른 세션도 쓰는 파일이니 고치기 직전에 다시 읽고, 전체를 새로 쓰지 말고 필요한 부분만 바꿉니다.
- 지시받지 않은 다른 내용은 고치거나 지우지 않습니다.
- 토큰 · 비밀번호 · 고객 정보는 적지 않습니다.
`;
