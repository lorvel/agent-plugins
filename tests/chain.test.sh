#!/bin/sh
# Tests for plugins/lorvel/scripts/lorvel-chain, the PostToolUse hook that, in a /lorvel:task-work
# run started with --chain, tells Claude and the user that the chain goes on once a subtask closes.
# Run from anywhere: sh tests/chain.test.sh
#
# Every case feeds the hook the JSON Claude Code would, with a transcript written here in the shape
# Claude Code writes it — one block of a message a line — and checks the exit status (always 0) and
# the exact output: the message, byte for byte, or nothing at all.

set -u
root=$(cd "$(dirname "$0")/.." && pwd) || exit 1
work=$(mktemp -d "${TMPDIR:-/tmp}/lorvel-chain-test.XXXXXX") || exit 1
[ -d "$work" ] || exit 1
work=$(cd "$work" && pwd) || exit 1
trap 'rm -rf "$work"' EXIT
trap 'rm -rf "$work"; exit 130' INT
trap 'rm -rf "$work"; exit 143' TERM

P=$root/plugins/lorvel
H=$P/scripts/lorvel-chain
TID=11edf4d1-2cbd-4171-a9d9-b0536e82408f
PARENT=90bd05a2-61a0-483b-8359-a57650d47d24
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
skill() { amsg "{\"type\":\"tool_use\",\"id\":\"toolu_s\",\"name\":\"Skill\",\"input\":{\"skill\":\"lorvel:task-work\",\"args\":$(js "$1")},\"caller\":{\"type\":\"direct\"}}" "${2:-false}"; }
skill_args_first() { amsg "{\"type\":\"tool_use\",\"id\":\"toolu_s\",\"name\":\"Skill\",\"input\":{\"args\":$(js "$1"),\"skill\":\"lorvel:task-work\"},\"caller\":{\"type\":\"direct\"}}"; }
say() { amsg "{\"type\":\"text\",\"text\":$(js "$1")}"; }
# logp <input fields after task_id> [server] [id] [task]: a log_progress call.
logp() { amsg "{\"type\":\"tool_use\",\"id\":\"${3:-toolu_l}\",\"name\":\"mcp__${2:-lorvel}__log_progress\",\"input\":{\"task_id\":\"${4:-LC-41}\"$1,\"note\":\"x\"},\"caller\":{\"type\":\"direct\"}}"; }
# Lines that are not events of the conversation, and copy messages again: an api-request-blob of a
# request that merged /compact's messages ahead of the command; a prompt queued while Claude
# worked. Then a tool's result, and Claude's words, that open the way a typed command does.
CMD='<command-message>lorvel:task-work</command-message>\n<command-name>/lorvel:task-work</command-name>\n<command-args>'
blob() { printf '{"type":"api-request-blob","sessionId":"s1","hash":"h1","message":{"role":"user","content":[{"type":"text","text":"<local-command-stdout>Compacted</local-command-stdout>"},{"type":"text","text":"<command-message>compact</command-message>\\n<command-name>/compact</command-name>\\n<command-args></command-args>"},{"type":"text","text":"%s%s</command-args>"}]}}\n' "$CMD" "$1"; }
queued() { printf '{"type":"queue-operation","operation":"enqueue","timestamp":"2026-12-10T05:00:00.000Z","sessionId":"s1","content":"%s%s</command-args>"}\n' "$CMD" "$1"; }
faked() { printf '{"parentUuid":"a","isSidechain":false,"type":"user","message":{"role":"user","content":[{"tool_use_id":"toolu_b","type":"tool_result","content":"%s%s</command-args>"}]},"uuid":"u2"}\n' "$CMD" "$1"; }
said() { amsg "{\"type\":\"text\",\"text\":\"$CMD$1</command-args>\"}"; }
# What a compaction leaves in the transcript, as Claude Code 2.1.341 writes it in the desktop app:
# the boundary, the files it put back, and the summary, sent as the user's message.
compacted() {
  printf '{"parentUuid":null,"logicalParentUuid":"a","isSidechain":false,"type":"system","subtype":"compact_boundary","content":"Conversation compacted","compactMetadata":{"trigger":"auto","preTokens":366672},"uuid":"c0","entrypoint":"claude-desktop"}\n'
  printf '{"parentUuid":"c0","isSidechain":false,"attachment":{"type":"compact_file_reference","filename":"/w/SKILL.md"},"type":"attachment","uuid":"c1"}\n'
  printf '{"parentUuid":"c1","isSidechain":false,"type":"user","message":{"role":"user","content":%s},"isCompactSummary":true,"uuid":"c2"}\n' \
    "$(js 'This session is being continued from a previous conversation. The user ran /lorvel:task-work LC-41 --chain --auto.')"
}
# The line of the call the hook is asked about: id toolu_9.
this() { logp ',"status":"completed"' lorvel toolu_9; }

# resp [status] [parent_id, "null" for none] [status_changed] [ref] [id]: log_progress's response,
# as the server words it and Claude Code passes an MCP tool's to the hook.
resp() {
  par=${2-$PARENT}
  [ "$par" = null ] || par="\"$par\""
  r=$(printf '{\n  "task": {\n    "id": "%s",\n    "parent_id": %s,\n    "title": "Greet in Vietnamese",\n    "status": "%s",\n    "status_def": {\n      "slug": "%s",\n      "label": "Done"\n    },\n    "ref": "%s",\n    "url": "https://app.lorvel.dev/p/live-checks/tasks/%s"\n  },\n  "entry": {\n    "id": "e1",\n    "status": "%s",\n    "status_slug": "%s"\n  },\n  "status_changed": %s\n}' \
    "${5-$TID}" "$par" "${1-completed}" "${1-completed}" "${4-LC-41}" "${5-$TID}" "${1-completed}" "${1-completed}" "${3-true}")
  printf '[{"type":"text","text":%s}]' "$(js "$r")"
}
# post <transcript> [response] [tool] [agent_id, "-" for none] [tool_use_id] [event]: the hook's input.
post() {
  a=${4--}
  if [ "$a" = - ]; then agent=''; else agent=",\"agent_id\":$(js "$a"),\"agent_type\":\"general-purpose\""; fi
  printf '{"session_id":"s1","transcript_path":%s,"cwd":"/w","permission_mode":"default","hook_event_name":%s,"tool_name":%s,"tool_input":{"task_id":"LC-41","status":"completed","note":"Closed."},"tool_response":%s,"tool_use_id":%s%s}\n' \
    "$(js "$1")" "$(js "${6-PostToolUse}")" "$(js "${3-mcp__lorvel__log_progress}")" "${2-$(resp)}" "$(js "${5-toolu_9}")" "$agent"
}
# want <flags> [ref]: the message the hook prints for it.
want() {
  r=${2:-LC-41}
  u="Chain from $r, checked by the lorvel plugin: $r is closed, and this run was started with --chain, so it goes on to the next open subtask of its parent, unless that one is blocked or none is left."
  c="Chain from $r, checked by the lorvel plugin: $r, a subtask, is closed, in a run of /lorvel:task-work started with --chain. Finish phase 6 as reference/shipping.md says. At step 7, the next open subtask, not blocked, is not handed over as a command: call the Skill tool with skill lorvel:task-work and args \"<its ref> $1\" — these flags exactly, as typed for this run — as Chain in SKILL.md says. Blocked, or none left: the chain ends there, as step 7 says."
  printf '{"systemMessage":%s,"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":%s}}' "$(js "$u")" "$(js "$c")"
}

# tx <name> <line>...: a transcript from those lines, each a command above; prints its path.
tx() {
  f=$work/t-$(printf '%s' "$1" | tr '/ ' '__').jsonl
  shift
  printf '%s\n' "$LISTING" > "$f"
  for l in "$@"; do eval "$l" >> "$f"; done
  printf '%s' "$f"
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
# case_ <name> <expected output> <line>...: the main conversation's close of LC-41 after those lines.
case_() {
  n=$1; w=$2; shift 2
  post "$(tx "$n" "$@" this)" > "$work/in"
  check "$n" "$w"
}
CA=$(want '--chain --auto')
C=$(want '--chain')

# The run this hook is about: --chain, then the close of its task, a subtask. Started in each way
# there is — typed, or the Skill call a run with --chain makes for the next subtask — through a
# server of any name. The flags passed on are the five the command defines, as typed, each once.
case_ typed-chain "$CA" "typed 'LC-41 --chain --auto'"
case_ text-chain "$C" "typed_text '--chain LC-41'"
case_ skill-chain "$CA" "skill 'LC-41 --chain --auto'"
case_ skill-args-first "$CA" "skill_args_first 'LC-41 --chain --auto'"
case_ flags-as-typed "$(want '--manual --chain --no-plan --plan')" "typed '--manual LC-41 --chain --no-plan --plan --chain'"
case_ only-its-flags "$C" "typed 'LC-41 --chain --fast, please --chain-all'"
case_ line-breaks "$CA" "typed 'LC-41
--chain	--auto'"
case_ lowercase-ref "$C" "typed 'lc-41 --chain'"
case_ ref-comma "$C" "typed 'LC-41, --chain'"
case_ by-id "$C" "typed 'https://app.lorvel.dev/p/live-checks/tasks/$TID --chain'"
case_ chained-run "$CA" "typed 'LC-40 --chain --auto'" "logp ',\"status\":\"completed\"' lorvel toolu_8 LC-40" "skill 'LC-41 --chain --auto'"
case_ from-parent "$CA" "typed 'LC-39 --chain --auto'" "skill 'LC-41 --chain --auto'"
case_ in-progress-first "$C" "typed 'LC-41 --chain'" "logp ',\"status\":\"in_progress\"'" "logp ',\"status_slug\":\"ready_for_production\"'"
case_ after-compact "$CA" "typed 'LC-41 --chain --auto'" compacted "blob 'LC-41 --chain --auto'"
case_ chain-blob-after-call "$C" "typed 'LC-41 --chain'" "blob 'LC-40'"
f=$(tx other-server "typed 'LC-41 --chain'" "logp ',\"status\":\"completed\"' f3be56c4-b438 toolu_9")
post "$f" "$(resp)" mcp__f3be56c4-b438__log_progress > "$work/in"; check other-server "$C"
# Closed by a def of the completed category the project names its own way: the response's status
# is the category.
T=$(tx base "typed 'LC-41 --chain'" this)
post "$T" > "$work/in"; check base "$C"
post "$T" "$(resp completed "$PARENT" true LC-41)" > "$work/in"; check by-def "$C"

# Closes this hook is not about: a task with no parent, one already closed, one moved anywhere but
# the completed category, a response in another shape.
post "$T" "$(resp completed null)" > "$work/in"; check no-parent ''
post "$T" "$(resp completed "")" > "$work/in"; check empty-parent ''
post "$T" "$(resp completed "$PARENT" false)" > "$work/in"; check already-closed ''
for s in dropped in_progress todo Completed; do
  post "$T" "$(resp "$s")" > "$work/in"; check "status: $s" ''
done
post "$T" "$(resp completed "$PARENT" true LC-42)" > "$work/in"; check other-task ''
post "$T" "$(resp completed "$PARENT" true LC-41 90bd05a2-61a0-483b-8359-a57650d47d25)" > "$work/in"; check same-ref-other-id "$C"
post "$T" "$(resp completed not-a-uuid)" > "$work/in"; check odd-parent ''
post "$T" "$(resp completed "$PARENT" true lc-41)" > "$work/in"; check odd-ref ''
post "$T" '[{"type":"text","text":"Error: task not found"}]' > "$work/in"; check error-text ''
post "$T" "[{\"type\":\"text\",\"text\":$(js '{"task": {"id": "x"}}')},$(resp | sed 's/^\[//; s/\]$//')]" > "$work/in"; check two-texts ''
r=$(printf '{\n  "task": {\n    "id": "%s",\n    "parent_id": "%s",\n    "title": "a \\"status_changed\\": true, x",\n    "status": "completed",\n    "ref": "LC-41"\n  },\n  "status_changed": false\n}' "$TID" "$PARENT")
post "$T" "[{\"type\":\"text\",\"text\":$(js "$r")}]" > "$work/in"; check changed-only-in-a-title ''
r=$(printf '{"task":{"id":"%s","parent_id":"%s","status":"completed","ref":"LC-41"},"status_changed":true}' "$TID" "$PARENT")
post "$T" "[{\"type\":\"text\",\"text\":$(js "$r")}]" > "$work/in"; check compact-response "$C"
r=$(printf '{"task":{"id":"%s","parent_id":"%s","status":"completed","ref":"LC-41"},"status_changed":true,' "$TID" "$PARENT")
post "$T" "[{\"type\":\"text\",\"text\":$(js "$r")}]" > "$work/in"; check cut-response ''

# Runs this hook is not about: no --chain, a flag that only starts like it, the word in a sentence,
# a later call without it, a run of another task, a run that closed or dropped a task since, a
# subagent's run, a call quoted or copied, no call to task-work at all.
case_ no-chain '' "typed 'LC-41 --auto'"
case_ skill-no-chain '' "skill 'LC-41 --auto'"
case_ chained-flag '' "typed 'LC-41 --chained'"
case_ chain-in-words '' "typed 'LC-41 and chain the rest'"
case_ later-call-no-chain '' "typed 'LC-41 --chain'" "typed 'LC-41'"
case_ later-skill-no-chain '' "typed 'LC-40 --chain'" "skill 'LC-41'"
case_ other-run '' "typed 'LC-42 --chain'"
case_ parent-run '' "typed 'LC-39 --chain'"
case_ no-ref '' "typed 'the greeting task --chain'"
case_ closed-since '' "typed 'LC-41 --chain'" "logp ',\"status\":\"completed\"' lorvel toolu_8"
case_ closed-by-def-since '' "typed 'LC-41 --chain'" "logp ',\"status_slug\":\"completed\"' lorvel toolu_8"
case_ dropped-since '' "typed 'LC-41 --chain'" "logp ',\"status\":\"dropped\"' lorvel toolu_8"
case_ sidechain-call '' "typed 'LC-41 --chain' true"
case_ sidechain-skill '' "typed 'LC-40'" "skill 'LC-41 --chain' true"
case_ quoted-call '' "umsg 'why does \\\"content\\\":\\\"<command-message>lorvel:task-work</command-message>\\n<command-args>LC-41 --chain</command-args> show up?'"
case_ no-task-work '' "say 'running --chain on LC-41'"
case_ chain-blob-only '' "typed 'LC-41'" "blob 'LC-41 --chain'"
case_ chain-queued-only '' "typed 'LC-41'" "queued 'LC-41 --chain'"
case_ chain-faked-by-a-tool '' "typed 'LC-41'" "faked 'LC-41 --chain'"
case_ chain-faked-by-claude '' "typed 'LC-41'" "said 'LC-41 --chain'"
case_ summary-only '' "typed 'LC-41'" compacted

# Calls this hook is not about: a subagent's, even with an empty agent_id; another tool; another
# event; an odd call id.
post "$T" "$(resp)" mcp__lorvel__log_progress a1b2c3d4 > "$work/in"; check subagent ''
post "$T" "$(resp)" mcp__lorvel__log_progress '' > "$work/in"; check empty-agent-id ''
for tool in mcp__lorvel__update_task mcp__lorvel__get_task mcp__lorvel__log_progress_x log_progress mcp____log_progress Bash; do
  post "$T" "$(resp)" "$tool" > "$work/in"; check "other tool: $tool" ''
done
post "$T" "$(resp)" mcp__lorvel__log_progress - toolu_9 PreToolUse > "$work/in"; check other-event ''
for id in 'toolu_"x' 'toolu x' ''; do
  post "$T" "$(resp)" mcp__lorvel__log_progress - "$id" > "$work/in"; check "odd id: $id" ''
done

# The call's own line not written yet, as in an interactive terminal: every line already written
# came before the call, and the hook reads them all, without waiting.
for c in "chain|$C|typed 'LC-41 --chain'" "no chain|''|typed 'LC-41'" "closed|''|typed 'LC-41 --chain'; logp ',\"status\":\"completed\"' lorvel toolu_8"; do
  name=${c%%|*}; rest=${c#*|}; w=${rest%%|*}; l=${rest#*|}
  [ "$w" = "''" ] && w=''
  f=$(tx "unwritten $name" "$l")
  t0=$(date +%s)
  post "$f" "$(resp)" mcp__lorvel__log_progress - toolu_unwritten > "$work/in"; check "call not written yet: $name" "$w"
  t=$(( $(date +%s) - t0 ))
  if [ "$t" -le 1 ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL call not written yet: $name: took ${t}s"; fi
done
# The command's own text, which names the flag, is not the flag.
f=$(tx own-text "typed 'LC-41'" "umsg '- \`--chain\` ⇒ once this run closes a subtask, it starts this command on the next one'" "say 'with --chain it goes on'")
post "$f" "$(resp)" mcp__lorvel__log_progress - toolu_never > "$work/in"; check own-text ''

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
typed 'LC-41 --chain' > "$f"
awk -v l="$(say 'A line of the run, long enough to stand for a tool result of some size.')" 'BEGIN { for (i = 0; i < 20000; i++) print l }' >> "$f"
this >> "$f"
post "$f" > "$work/in"
t0=$(date +%s); check big-transcript "$C"; t=$(( $(date +%s) - t0 ))
if [ "$t" -le 5 ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL big-transcript: took ${t}s"; fi

# Run through a plugin folder reached by a symbolic link, as the skills-dir install does.
ln -s "$P" "$work/link"
post "$T" > "$work/in"
got=$(sh "$work/link/scripts/lorvel-chain" < "$work/in")
if [ "$got" = "$C" ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL symlinked plugin: $got"; fi

# The hook is declared after the Lorvel server's log_progress calls, and nowhere else.
J=$P/hooks/hooks.json
if [ "$(grep -c '"command": "sh \\"${CLAUDE_PLUGIN_ROOT}/scripts/lorvel-chain\\""' "$J")" = 1 ] \
  && awk '/"matcher"/ { m = $0 } /lorvel-chain/ { if (m !~ /"mcp__\.\*__log_progress"/) bad = 1 } /"PreToolUse"/ { pre = 1 } pre && /lorvel-chain/ { bad = 1 } END { exit bad }' "$J"; then
  pass=$((pass + 1))
else
  fail=$((fail + 1)); echo "FAIL hooks.json: not the hook this suite tests"
fi

echo "chain tests: $pass passed, $fail failed"
[ "$fail" = 0 ]
