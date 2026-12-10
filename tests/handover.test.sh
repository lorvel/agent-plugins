#!/bin/sh
# Tests for plugins/lorvel/scripts/lorvel-handover, the PostToolUse hook that shows the user the
# hand-over of a /lorvel:task-work run that ships without waiting — by --auto, or by the task's
# Ship mode — the note of its move to the def for work done, before the run ships. Run from anywhere: sh tests/handover.test.sh
#
# Every case feeds the hook the JSON Claude Code would, with a transcript written here in the shape
# Claude Code writes it — one block of a message a line — and checks the exit status (always 0) and
# the exact output: the message, byte for byte, or nothing at all.

set -u
root=$(cd "$(dirname "$0")/.." && pwd) || exit 1
work=$(mktemp -d "${TMPDIR:-/tmp}/lorvel-handover-test.XXXXXX") || exit 1
[ -d "$work" ] || exit 1
work=$(cd "$work" && pwd) || exit 1
trap 'rm -rf "$work"' EXIT
trap 'rm -rf "$work"; exit 130' INT
trap 'rm -rf "$work"; exit 143' TERM

P=$root/plugins/lorvel
H=$P/scripts/lorvel-handover
URL=https://app.lorvel.dev/p/live-checks/tasks/11edf4d1-2cbd-4171-a9d9-b0536e82408f
BASE=https://app.lorvel.dev/p/live-checks/
pass=0
fail=0

# js <string>: the string as a JSON string literal, the way JSON.stringify writes it.
js() {
  printf '%s' "$1" | LC_ALL=C awk '
    BEGIN { for (i = 1; i < 32; i++) code[sprintf("%c", i)] = sprintf("\\u%04x", i)
            code["\n"] = "\\n"; code["\t"] = "\\t"; code["\r"] = "\\r"; ORS = "" }
    { if (NR > 1) t = t "\\n"
      for (i = 1; i <= length($0); i++) { c = substr($0, i, 1)
        if (c == "\\" || c == "\"") t = t "\\" c; else if (c in code) t = t code[c]; else t = t c } }
    END { print "\"" t "\"" }'
}

# Transcript lines, in the shape Claude Code writes them.
LISTING='{"type":"attachment","attachment":{"type":"skill_listing","content":"- lorvel:task-work: Step 4 — work one Lorvel task end to end"}}'
typed() { printf '{"parentUuid":null,"isSidechain":%s,"type":"user","message":{"role":"user","content":%s},"uuid":"u0"}\n' "${2:-false}" \
  "$(js "<command-message>lorvel:task-work</command-message>
<command-name>/lorvel:task-work</command-name>
<command-args>$1</command-args>")"; }
typed_text() { printf '{"parentUuid":null,"isSidechain":false,"type":"user","message":{"role":"user","content":[{"type":"text","text":%s}]},"uuid":"u0"}\n' \
  "$(js "<command-message>lorvel:task-work</command-message>
<command-name>/lorvel:task-work</command-name>
<command-args>$1</command-args>")"; }
umsg() { printf '{"parentUuid":null,"isSidechain":false,"type":"user","message":{"role":"user","content":%s},"uuid":"u0"}\n' "$(js "$1")"; }
amsg() { printf '{"parentUuid":"x","isSidechain":%s,"message":{"model":"claude-opus-5-5","id":"msg_1","type":"message","role":"assistant","content":[%s],"stop_reason":null},"type":"assistant","uuid":"a"}\n' "${2:-false}" "$1"; }
skill() { amsg "{\"type\":\"tool_use\",\"id\":\"toolu_s\",\"name\":\"Skill\",\"input\":{\"skill\":\"lorvel:task-work\",\"args\":$(js "$1")},\"caller\":{\"type\":\"direct\"}}"; }
skill_args_first() { amsg "{\"type\":\"tool_use\",\"id\":\"toolu_s\",\"name\":\"Skill\",\"input\":{\"args\":$(js "$1"),\"skill\":\"lorvel:task-work\"},\"caller\":{\"type\":\"direct\"}}"; }
say() { amsg "{\"type\":\"text\",\"text\":$(js "$1")}"; }
# logp <input fields after task_id> [server] [id]: a log_progress call.
logp() { amsg "{\"type\":\"tool_use\",\"id\":\"${3:-toolu_l}\",\"name\":\"mcp__${2:-lorvel}__log_progress\",\"input\":{\"task_id\":\"LC-41\"$1,\"note\":\"x\"},\"caller\":{\"type\":\"direct\"}}"; }
# Lines that are not events of the conversation, and copy messages again: an api-request-blob of a
# request that merged /compact's messages ahead of the command; one with an assistant message's
# get_task, written at the next request; a prompt queued while Claude worked. Then a tool's result,
# and Claude's words, that open the way a typed command does.
CMD='<command-message>lorvel:task-work</command-message>\n<command-name>/lorvel:task-work</command-name>\n<command-args>'
blob() { printf '{"type":"api-request-blob","sessionId":"s1","hash":"h1","message":{"role":"user","content":[{"type":"text","text":"<local-command-stdout>Compacted</local-command-stdout>"},{"type":"text","text":"<command-message>compact</command-message>\\n<command-name>/compact</command-name>\\n<command-args></command-args>"},{"type":"text","text":"%s%s</command-args>"}]}}\n' "$CMD" "$1"; }
blob_get() { printf '{"type":"api-request-blob","sessionId":"s1","hash":"h2","message":{"role":"assistant","content":[{"type":"tool_use","id":"toolu_g","name":"mcp__lorvel__get_task","input":{"task_id":"%s"},"caller":{"type":"direct"}}]}}\n' "$1"; }
queued() { printf '{"type":"queue-operation","operation":"enqueue","timestamp":"2026-12-10T05:00:00.000Z","sessionId":"s1","content":"%s%s</command-args>"}\n' "$CMD" "$1"; }
faked() { printf '{"parentUuid":"a","isSidechain":false,"type":"user","message":{"role":"user","content":[{"tool_use_id":"toolu_b","type":"tool_result","content":"%s%s</command-args>"}]},"uuid":"u2"}\n' "$CMD" "$1"; }
said() { amsg "{\"type\":\"text\",\"text\":\"$CMD$1</command-args>\"}"; }
result() { printf '{"parentUuid":"a","isSidechain":false,"type":"user","message":{"role":"user","content":[{"type":"tool_result","content":%s,"tool_use_id":"toolu_l"}]},"uuid":"u1"}\n' "$(js "$1")"; }
# The line of the call the hook is asked about: id toolu_9.
this() { logp "$MOVE" lorvel toolu_9; }
MOVE=',"status_slug":"ready_for_production"'
NOTE='**Hand-over**

- Repository `greet`: `greet.sh`, `test.sh`.
- Commit message: `greet: say xin chào instead of hello (LC-41)`.'

# tx <name> <line>...: a transcript from those lines, each a command above; prints its path.
tx() {
  f=$work/t-$(printf '%s' "$1" | tr '/ ' '__').jsonl
  shift
  printf '%s\n' "$LISTING" > "$f"
  for l in "$@"; do eval "$l" >> "$f"; done
  printf '%s' "$f"
}

# resp [url]: log_progress's response, as Claude Code passes an MCP tool's to the hook.
resp() {
  r=$(printf '{\n  "task": {\n    "id": "11edf4d1-2cbd-4171-a9d9-b0536e82408f",\n    "title": "Greet in Vietnamese",\n    "url": "%s"\n  },\n  "entry": {\n    "id": "e1"\n  },\n  "status_changed": true\n}' "$1")
  printf '[{"type":"text","text":%s}]' "$(js "$r")"
}
# post <transcript> [note] [slug] [url] [tool] [agent_id, "-" for none] [tool_use_id] [event]: the hook's input.
post() {
  a=${6--}
  if [ "$a" = - ]; then agent=''; else agent=",\"agent_id\":$(js "$a"),\"agent_type\":\"general-purpose\""; fi
  if [ -n "${3-ready_for_production}" ]; then s=",\"status_slug\":$(js "${3-ready_for_production}")"; else s=''; fi
  printf '{"session_id":"s1","transcript_path":%s,"cwd":"/w","permission_mode":"default","hook_event_name":%s,"tool_name":%s,"tool_input":{"task_id":"LC-41"%s,"note":%s},"tool_response":%s,"tool_use_id":%s%s}\n' \
    "$(js "$1")" "$(js "${8-PostToolUse}")" "$(js "${5-mcp__lorvel__log_progress}")" "$s" "$(js "${2-$NOTE}")" \
    "$(resp "${4-$URL}")" "$(js "${7-toolu_9}")" "$agent"
}
# want <note as shown> [slug] [url] [how]: the message the hook prints for it.
want() {
  m="Hand-over from /lorvel:task-work ${4:---auto}, as logged when the task moved to ${2:-ready_for_production} (shown by the lorvel plugin):

$1"
  [ -z "${3-$URL}" ] || m="$m

Task: ${3-$URL}"
  printf '{"systemMessage":%s}' "$(js "$m")"
}

# check <case> <expected output> — reads the hook's input from $work/in.
check() {
  got=$(sh "$H" < "$work/in")
  rc=$?
  if [ "$rc" != 0 ]; then
    fail=$((fail + 1)); echo "FAIL $1: exit $rc"
  elif [ "$got" != "$2" ]; then
    fail=$((fail + 1)); printf 'FAIL %s\n  want: %s\n  got:  %s\n' "$1" "$2" "$got"
  else
    pass=$((pass + 1))
  fi
}
SHOW=$(want "$NOTE")
# case_ <name> <expected output> <line>...: the main conversation's move with $NOTE after those lines.
case_() {
  n=$1; w=$2; shift 2
  post "$(tx "$n" "$@" this)" > "$work/in"
  check "$n" "$w"
}

# The run this hook is about: --auto, then the move to the def for work done. Called in each way
# there is, through a server of any name, to a def of any name.
case_ typed-auto "$SHOW" "typed 'LC-41 --auto'"
case_ text-auto "$SHOW" "typed_text '--auto LC-41'"
case_ skill-auto "$SHOW" "skill 'LC-41 --auto'"
case_ skill-args-first "$SHOW" "skill_args_first 'LC-41 --auto'"
case_ auto-then-plan "$SHOW" "typed 'LC-41 --auto --no-plan'" "logp ',\"status\":\"in_progress\"'" "result '{}'"
case_ hand-over-written-too "$SHOW" "typed 'LC-41 --auto'" "say '**Hand-over** — greet.sh, test.sh.'"
f=$(tx other-server "typed 'LC-41 --auto'" "logp '$MOVE' f3be56c4-b438 toolu_9")
post "$f" "$NOTE" ready_for_production "$URL" mcp__f3be56c4-b438__log_progress > "$work/in"; check other-server "$SHOW"
f=$(tx other-def "typed 'LC-41 --auto'" this)
post "$f" "$NOTE" in_review > "$work/in"; check other-def "$(want "$NOTE" in_review)"
case_ later-call-auto "$SHOW" "typed 'LC-41'" "logp '$MOVE'" "typed 'LC-42 --auto'"
case_ auto-after-close "$SHOW" "typed 'LC-41 --auto'" "logp ',\"status\":\"completed\"'" "typed 'LC-42 --auto'"

# What the note becomes: Lorvel's own links turn into webapp links under the task's project, and
# the rest stays byte for byte, whatever it holds.
T=$(tx base "typed 'LC-41 --auto'" this)
L='Wrote [KU-16](lorvel://ku/8c5acd2b-c71f-4f5b-89b5-43a2f9574e65) for lorvel://task/LC-41; see lorvel://task/90bd05a2-61a0-483b-8359-a57650d47d24, not lorvel://ku/KU-16 or lorvel://task/lc-41.'
post "$T" "$L" > "$work/in"
check links "$(want "Wrote [KU-16](${BASE}knowledge/8c5acd2b-c71f-4f5b-89b5-43a2f9574e65) for ${BASE}tasks/LC-41; see ${BASE}tasks/90bd05a2-61a0-483b-8359-a57650d47d24, not lorvel://ku/KU-16 or lorvel://task/lc-41.")"
# No task link in the response — a failed call, or an answer of another shape: nothing is shown.
post "$T" "$L" ready_for_production '' > "$work/in"; check no-url ''
for u in http://app.lorvel.dev/p/x/tasks/1 https://app.lorvel.dev/p/x/knowledge/1 'https://app.lorvel.dev/p/x/tasks/1\"x' 'https://a b/p/x/tasks/1' ftp://h/tasks/1; do
  post "$T" "$L" ready_for_production "$u" > "$work/in"; check "odd url: $u" ''
done
O='Quotes "x", a backslash \ and \n as text, a	tab, a carriage return, Vietnamese: xin chào, đã ghi.'
post "$T" "$O" > "$work/in"; check every-character "$(want "$O")"
CR=$(printf 'line one\r\nline two')
post "$T" "$CR" > "$work/in"; check carriage-return "$(want "$CR")"
post "$T" | sed 's/"note":"/"note":"\\u001bescape, /' > "$work/in"; check escape-left-out "$(want "escape, $NOTE")"
# A note over 6000 bytes is cut at its last line break inside them, else at its last space.
long=$(awk 'BEGIN { for (i = 0; i < 150; i++) printf "line %03d of the hand-over, long enough to fill the screen.\n", i }')
post "$T" "$long" > "$work/in"
cut=$(printf '%s\n' "$long" | awk '{ n += length($0) + 1; if (n > 6000) exit; print }')
check long-note "$(want "$cut
… (cut here: the whole note is in the task's log)")"
words=$(awk 'BEGIN { for (i = 0; i < 1000; i++) printf "w%05d ", i }')
post "$T" "$words" > "$work/in"
cutw=$(printf '%s' "$words" | awk '{ s = substr($0, 1, 6000); sub(/ [^ ]*$/, "", s); print s }')
check long-words "$(want "$cutw
… (cut here: the whole note is in the task's log)")"
huge=$(awk 'BEGIN { for (i = 0; i < 8000; i++) printf "0123456789" }')
post "$T" "$huge" > "$work/in"; check note-over-the-reader-cap ''

# Moves this hook is not about: by category only, to in_progress, completed or dropped, with no note.
for s in '' in_progress completed dropped 'Ready' 'ready-for-production'; do
  post "$T" "$NOTE" "$s" > "$work/in"; check "move: '$s'" ''
done
post "$T" '' > "$work/in"; check empty-note ''
post "$T" '
	 ' > "$work/in"; check blank-note ''

# Runs this hook is not about: no --auto, a flag that only starts like it, a later call without
# it, a run that closed or dropped a task since, no call to task-work at all.
case_ no-auto '' "typed 'LC-41'"
case_ skill-no-auto '' "skill 'LC-41'"
case_ autopilot '' "typed 'LC-41 --autopilot'"
case_ auto-in-words '' "typed 'LC-41 auto'"
case_ later-call-no-auto '' "typed 'LC-41 --auto'" "typed 'LC-42'"
case_ closed-since '' "typed 'LC-41 --auto'" "logp ',\"status\":\"completed\"'"
case_ closed-by-def '' "typed 'LC-41 --auto'" "logp ',\"status_slug\":\"completed\"'"
case_ dropped-since '' "typed 'LC-41 --auto'" "logp ',\"status\":\"dropped\"'"
case_ sidechain-call '' "typed 'LC-41 --auto' true"
case_ quoted-call '' "umsg 'why does \\\"content\\\":\\\"<command-message>lorvel:task-work</command-message>\\n<command-args>LC-41 --auto</command-args> show up?'"
case_ no-task-work '' "say 'running --auto'"
case_ quoted-close-only '' "typed 'LC-41'" "say 'it logged \"status\":\"completed\" for --auto runs'"
case_ auto-and-manual '' "typed 'LC-41 --auto --manual'"
case_ auto-blob-only '' "blob 'LC-41 --auto'"
case_ auto-queued-only '' "queued 'LC-41 --auto'"
case_ auto-faked-by-a-tool '' "typed 'LC-41'" "faked 'LC-41 --auto'"
case_ auto-faked-by-claude '' "typed 'LC-41'" "said 'LC-41 --auto'"
case_ auto-after-compact "$SHOW" "typed 'LC-41 --auto'" "blob 'LC-41 --auto'"
case_ manual-and-auto '' "typed '--manual LC-41 --auto'"

# Ship mode: lorvel-ship's message for the latest read of the run's task, as Claude Code keeps it —
# a hook_additional_context attachment — says Auto applies to this run. Any other message, none,
# or one Claude Code did not keep as that hook's, shows nothing.
SHIP='Ship mode of LC-41, checked by the lorvel plugin: '
AUTO="${SHIP}Auto applies to this run. Once every gate is green, STOP-3 does not wait for approval."
att() { printf '{"parentUuid":"r","isSidechain":%s,"attachment":{"type":"%s","content":[%s],"hookName":"PostToolUse:mcp__lorvel__get_task","toolUseID":"toolu_g","hookEvent":"PostToolUse","hookKinds":["PluginHookText"]},"type":"attachment","uuid":"x","entrypoint":"cli"}\n' \
  "${3:-false}" "${2:-hook_additional_context}" "$1"; }
ok() { att "$(js "$AUTO")"; }
gett() { amsg "{\"type\":\"tool_use\",\"id\":\"toolu_g\",\"name\":\"mcp__lorvel__get_task\",\"input\":{\"task_id\":\"$1\"},\"caller\":{\"type\":\"direct\"}}"; }
MODE=$(want "$NOTE" '' "$URL" 'on a task in Ship mode Auto')
case_ mode-auto "$MODE" "typed 'LC-41'" "gett LC-41" ok
case_ mode-auto-skill "$MODE" "skill 'LC-41'" "gett LC-41" ok
case_ mode-auto-by-id "$MODE" "typed 'https://app.lorvel.dev/p/live-checks/tasks/11edf4d1-2cbd-4171-a9d9-b0536e82408f'" "gett 11edf4d1-2cbd-4171-a9d9-b0536e82408f" ok
case_ mode-auto-ref-comma "$MODE" "typed 'LC-41, please'" "gett LC-41" ok
case_ mode-auto-blob-of-read "$MODE" "typed 'LC-41'" "gett LC-41" ok "blob_get LC-41"
case_ mode-auto-queued-flag "$MODE" "typed 'LC-41'" "gett LC-41" ok "queued 'LC-41 --manual'"
case_ mode-auto-lowercase "$MODE" "typed 'lc-41'" "gett lc-41" ok
case_ mode-auto-flag-too "$SHOW" "typed 'LC-41 --auto'" "gett LC-41" ok
case_ mode-auto-later-read "$MODE" "typed 'LC-41'" "gett LC-41" "att \"\$(js \"\${SHIP}Manual. STOP-3 waits for approval.\")\"" "gett LC-41" ok
case_ mode-auto-other-read "$MODE" "typed 'LC-41'" "gett LC-41" ok "gett LC-40"
case_ mode-auto-second-text "$MODE" "typed 'LC-41'" "gett LC-41" "att \"\$(js 'Another plugin says hello.'),\$(js \"\$AUTO\")\""
case_ mode-auto-in-progress "$MODE" "typed 'LC-41'" "gett LC-41" ok "logp ',\"status\":\"in_progress\"'"
case_ mode-manual-flag '' "typed 'LC-41 --manual'" "gett LC-41" ok
case_ mode-manual-flag-blob '' "typed 'LC-41 --manual'" "blob 'LC-41 --manual'" "gett LC-41" ok
case_ mode-no-ref '' "typed 'the greeting task'" "gett LC-41" ok
case_ mode-manual '' "typed 'LC-41'" "gett LC-41" "att \"\$(js \"\${SHIP}Manual. STOP-3 waits for approval.\")\""
case_ mode-not-applied '' "typed 'LC-41'" "gett LC-41" "att \"\$(js \"\${SHIP}Auto, but it does not apply to this run: this session runs as sdk-cli.\")\""
case_ mode-read-again-unsaid '' "typed 'LC-41'" "gett LC-41" ok "gett LC-41"
case_ mode-read-again-manual '' "typed 'LC-41'" "gett LC-41" ok "gett LC-41" "att \"\$(js \"\${SHIP}Manual. STOP-3 waits for approval.\")\""
case_ mode-read-by-id '' "typed 'LC-41'" "gett LC-41" ok "gett 11edf4d1-2cbd-4171-a9d9-b0536e82408f"
case_ mode-other-task '' "typed 'LC-41'" "gett LC-40" "att \"\$(js 'Ship mode of LC-40, checked by the lorvel plugin: Auto applies to this run.')\""
case_ mode-earlier-run '' "typed 'LC-41'" "gett LC-41" ok "typed 'LC-41'"
case_ mode-before-run '' "gett LC-41" ok
case_ mode-then-closed '' "typed 'LC-41'" "gett LC-41" ok "logp ',\"status\":\"completed\"'"
case_ mode-sidechain '' "typed 'LC-41'" "gett LC-41" "att \"\$(js \"\$AUTO\")\" hook_additional_context true"
case_ mode-system-message-only '' "typed 'LC-41'" "gett LC-41" "att \"\$(js \"\$AUTO\")\" hook_system_message"
case_ mode-words-not-first '' "typed 'LC-41'" "gett LC-41" "att \"\$(js \"Note: \$AUTO\")\""
case_ mode-quoted '' "typed 'LC-41'" "gett LC-41" "umsg \"\$(att \"\$(js \"\$AUTO\")\")\""
case_ mode-said-in-chat '' "typed 'LC-41'" "gett LC-41" "say \"\$AUTO\""

# Calls this hook is not about: a subagent's, even with an empty agent_id; another tool; another
# event.
post "$T" > "$work/in"; check base "$SHOW"
post "$T" "$NOTE" ready_for_production "$URL" mcp__lorvel__log_progress a1b2c3d4 > "$work/in"; check subagent ''
post "$T" "$NOTE" ready_for_production "$URL" mcp__lorvel__log_progress '' > "$work/in"; check empty-agent-id ''
for tool in mcp__lorvel__update_task mcp__lorvel__log_progress_x log_progress mcp____log_progress Bash; do
  post "$T" "$NOTE" ready_for_production "$URL" "$tool" > "$work/in"; check "other tool: $tool" ''
done
post "$T" "$NOTE" ready_for_production "$URL" mcp__lorvel__log_progress - toolu_9 PreToolUse > "$work/in"; check other-event ''
for id in 'toolu_"x' 'toolu x' ''; do
  post "$T" "$NOTE" ready_for_production "$URL" mcp__lorvel__log_progress - "$id" > "$work/in"; check "odd id: $id" ''
done
# The call's own line not written yet, as in an interactive terminal, where Claude Code writes the
# message holding the call only after its hooks return: every line already written came before the
# call, and the hook reads them all, without waiting.
t0=$(date +%s)
post "$T" "$NOTE" ready_for_production "$URL" mcp__lorvel__log_progress - toolu_unwritten > "$work/in"; check call-not-written-yet "$SHOW"
t=$(( $(date +%s) - t0 ))
if [ "$t" -le 1 ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL call-not-written-yet: took ${t}s"; fi
for c in "mode|$MODE|typed 'LC-41'; gett LC-41; ok" "manual|''|typed 'LC-41 --manual'; gett LC-41; ok" \
  "re-read|''|typed 'LC-41'; gett LC-41; ok; gett LC-41" "closed|''|typed 'LC-41 --auto'; logp ',\"status\":\"completed\"'"; do
  name=${c%%|*}; rest=${c#*|}; w=${rest%%|*}; l=${rest#*|}
  [ "$w" = "''" ] && w=''
  f=$(tx "unwritten $name" "$l")
  post "$f" > "$work/in"; check "call not written yet: $name" "$w"
done
# The command's own text, which names the flag, is not the flag.
for c in "say 'hello'" "typed 'LC-41'" "typed 'LC-41'; umsg '- \`--auto\` ⇒ turns STOP-3 off'; say 'with --auto it ships'"; do
  f=$(tx "no-wait $c" "$c")
  t0=$(date +%s)
  post "$f" "$NOTE" ready_for_production "$URL" mcp__lorvel__log_progress - toolu_never > "$work/in"; check "no wait: $c" ''
  t=$(( $(date +%s) - t0 ))
  if [ "$t" -le 1 ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL no wait: $c: took ${t}s"; fi
done

# Claude Code may write the call's line after the hook starts: the hook reads what is there.
f=$(tx late "typed 'LC-41 --auto'")
post "$f" > "$work/in"
( sleep 1; this >> "$f" ) &
check late-line "$SHOW"
wait

# A transcript the hook cannot read: missing, a folder, an empty path, a path with a line break.
nl='
'
for t in "$work/missing.jsonl" "$work" "" "$T$nl/etc/passwd"; do
  post "$t" > "$work/in"; check transcript-unreadable ''
done
# Input that is not what Claude Code sends: nothing, exit 0.
post "$T" | cut -c1-80 > "$work/in"; check cut-json ''
printf '' > "$work/in"; check empty ''
post "$T" | sed 's/}$/}}/' > "$work/in"; check trailing-garbage ''

# A long transcript is read in time well under the hook's 10-second timeout.
f=$work/t-big.jsonl
typed 'LC-41 --auto' > "$f"
awk -v l="$(say "$NOTE")" 'BEGIN { for (i = 0; i < 20000; i++) print l }' >> "$f"
this >> "$f"
post "$f" > "$work/in"
t0=$(date +%s); check big-transcript "$SHOW"; t=$(( $(date +%s) - t0 ))
if [ "$t" -le 5 ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL big-transcript: took ${t}s"; fi

# Run through a plugin folder reached by a symbolic link, as the skills-dir install does.
ln -s "$P" "$work/link"
post "$T" > "$work/in"
got=$(sh "$work/link/scripts/lorvel-handover" < "$work/in")
if [ "$got" = "$SHOW" ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL symlinked plugin: $got"; fi

# The hook is declared after the Lorvel server's log_progress calls, and nowhere else.
J=$P/hooks/hooks.json
if grep -q '"matcher": "mcp__\.\*__log_progress"' "$J" \
  && [ "$(grep -c '"command": "sh \\"${CLAUDE_PLUGIN_ROOT}/scripts/lorvel-handover\\""' "$J")" = 1 ] \
  && awk '/"PreToolUse"/ { pre = 1 } pre && /lorvel-handover/ { bad = 1 } END { exit bad }' "$J"; then
  pass=$((pass + 1))
else
  fail=$((fail + 1)); echo "FAIL hooks.json: not the hook this suite tests"
fi

echo "handover tests: $pass passed, $fail failed"
[ "$fail" = 0 ]
