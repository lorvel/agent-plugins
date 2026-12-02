#!/bin/sh
# Tests for plugins/lorvel/scripts/lorvel-fence, the PreToolUse hook that keeps subagents out of
# .lorvel/ in a session that has run /lorvel:task-work. Run from anywhere: sh tests/fence.test.sh
#
# Every case feeds the hook the JSON Claude Code would, with a transcript written here in the shape
# Claude Code writes it, and checks the exit status (always 0) and the exact output: the refusal,
# or nothing at all.

set -u
root=$(cd "$(dirname "$0")/.." && pwd) || exit 1
work=$(mktemp -d "${TMPDIR:-/tmp}/lorvel-fence-test.XXXXXX") || exit 1
[ -d "$work" ] || exit 1
work=$(cd "$work" && pwd) || exit 1
trap 'rm -rf "$work"' EXIT
trap 'rm -rf "$work"; exit 130' INT
trap 'rm -rf "$work"; exit 143' TERM

P=$root/plugins/lorvel
F=$P/scripts/lorvel-fence
DENY='{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"loader-only: this session runs /lorvel:task-work, and a file in .lorvel/ reaches the model only through the lorvel plugin'"'"'s loader, which checks it first. Do not open or list .lorvel/; carry on without it."}}'
nl='
'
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

# Transcripts, one JSON object a line as Claude Code writes them. Each one lists the plugin's skills,
# as every session with the plugin does; only some call task-work.
LISTING='{"type":"attachment","attachment":{"type":"skill_listing","content":"- lorvel:task-work: Step 4 — work one Lorvel task end to end\n- lorvel:task-create: Step 1"}}'
transcript() {
  f=$work/t-$1.jsonl
  printf '%s\n' "$LISTING" > "$f"
  case $1 in
    typed) printf '%s\n' '{"type":"user","message":{"role":"user","content":"<command-message>lorvel:task-work</command-message>\n<command-name>/lorvel:task-work</command-name>\n<command-args>LC-41</command-args>"}}' >> "$f" ;;
    text) printf '%s\n' '{"type":"user","message":{"role":"user","content":[{"type":"text","text":"<command-message>lorvel:task-work</command-message>\n<command-name>/lorvel:task-work</command-name>\n<command-args>LC-41 --auto</command-args>"}]}}' >> "$f" ;;
    skill) printf '%s\n' '{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","id":"toolu_1","name":"Skill","input":{"skill":"lorvel:task-work","args":"LC-41"}}]}}' >> "$f" ;;
    # The same words, quoted: in what the user typed, and in a command the model ran.
    quoted) printf '%s\n' \
      '{"type":"user","message":{"role":"user","content":"why does \"content\":\"<command-message>lorvel:task-work</command-message> show up?"}}' \
      '{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","id":"toolu_2","name":"Bash","input":{"command":"grep -F '"'"'\"skill\":\"lorvel:task-work\"'"'"' t.jsonl"}}]}}' >> "$f" ;;
    other) printf '%s\n' '{"type":"user","message":{"role":"user","content":"<command-message>lorvel:task-create</command-message>\n<command-name>/lorvel:task-create</command-name>"}}' >> "$f" ;;
    none) ;;
  esac
  printf '%s' "$f"
}
T=$(transcript typed)

# pre <tool> <tool_input JSON> [transcript path] [agent_id, "-" for none]: the hook's standard input.
pre() {
  a=${4-a1b2c3d4}
  if [ "$a" = - ]; then agent=''; else agent=",\"agent_id\":$(js "$a"),\"agent_type\":\"general-purpose\""; fi
  printf '{"session_id":"s1","transcript_path":%s,"cwd":"/w","permission_mode":"default","hook_event_name":"PreToolUse","tool_name":%s,"tool_input":%s,"tool_use_id":"toolu_9"%s}\n' \
    "$(js "${3-$T}")" "$(js "$1")" "$2" "$agent"
}
bash_in() { printf '{"command":%s,"description":"x"}' "$(js "$1")"; }

# check <case> <deny|allow> — reads the hook's input from $work/in.
check() {
  got=$(sh "$F" < "$work/in")
  rc=$?
  if [ "$2" = deny ]; then want=$DENY; else want=''; fi
  if [ "$rc" != 0 ]; then
    fail=$((fail + 1)); echo "FAIL $1: exit $rc"
  elif [ "$got" != "$want" ]; then
    fail=$((fail + 1)); printf 'FAIL %s\n  want: %s\n  got:  %s\n' "$1" "$want" "$got"
  else
    pass=$((pass + 1))
  fi
}

# A subagent opening the customisation, in a session that has called task-work in each way there is.
for how in typed text skill; do
  pre Read '{"file_path":"/w/.lorvel/task-work.md"}' "$(transcript $how)" > "$work/in"
  check "subagent-read-after-$how" deny
done
pre Read '{"file_path":"/w/.lorvel/task-work.local.md","limit":20}' > "$work/in"
check subagent-read-personal deny

# The main thread is held by SKILL.md's rule, not this hook; and so is an agent_id left empty.
pre Read '{"file_path":"/w/.lorvel/task-work.md"}' "$T" - > "$work/in"
check main-thread allow
pre Read '{"file_path":"/w/.lorvel/task-work.md"}' "$T" '' > "$work/in"
check empty-agent-id allow

# A session that has not called task-work: the plugin's skills listed, another command run, or the
# words that mark a call only quoted.
for how in none other quoted; do
  pre Read '{"file_path":"/w/.lorvel/task-work.md"}' "$(transcript $how)" > "$work/in"
  check "no-task-work-$how" allow
done
# A transcript the hook cannot read: missing, a folder, an empty path, a path with a line break.
for t in "$work/missing.jsonl" "$work" "" "$T$nl/etc/passwd"; do
  pre Read '{"file_path":"/w/.lorvel/task-work.md"}' "$t" > "$work/in"
  check "transcript-unreadable" allow
done

# Bash: any command naming .lorvel, apart from the checks by name the commands write.
for c in 'cat .lorvel/task-work.md' 'ls -a .lorvel' 'python3 test_calc.py; cat .lorvel/task-work.md | head -50' \
  "cd /w/.lorvel && cat *" 'find . -path "*/.lorvel/*"' "sed -n 1,9p '/w/.lorvel/task-work.md'"; do
  pre Bash "$(bash_in "$c")" > "$work/in"
  check "bash: $c" deny
done
for cmd in task-work task-create task-split; do
  pre Bash "$(bash_in "ls -d -- '/w/a b/.lorvel/$cmd.md' '/w/a b/.lorvel/$cmd.local.md'")" > "$work/in"
  check "check-by-name: $cmd" allow
done
for c in "ls -d -- '/w/.lorvel/task-work.md' '/w/.lorvel/task-work.local.md'; cat /w/.lorvel/task-work.md" \
  "ls -d -- '/w/.lorvel/task-work.md' '/x/.lorvel/task-work.local.md'" \
  "ls -d -- '/w/.lorvel/notes.md' '/w/.lorvel/notes.local.md'" \
  "ls -d -- '/w/.lorvel/task-work.md' '/w/.lorvel/task-work.local.md' /w/.lorvel"; do
  pre Bash "$(bash_in "$c")" > "$work/in"
  check "not-a-check-by-name: $c" deny
done
# A line break after it, as JSON writes one (js drops a final one): fine alone, not before more.
q="ls -d -- '/w/.lorvel/task-work.md' '/w/.lorvel/task-work.local.md'"
pre Bash "{\"command\":$(js "$q" | sed 's/"$/\\n"/')}" > "$work/in"; check check-by-name-line-break allow
pre Bash "{\"command\":$(js "$q" | sed 's/"$/\\ncat \/w\/.lorvel\/task-work.md"/')}" > "$work/in"; check check-by-name-then-more deny
# A longer name that only contains it is another folder.
for c in 'cat ~/.lorvel-work/notes.md' 'cat x.lorvel' 'cat .lorvelrc' 'git ls-files'; do
  pre Bash "$(bash_in "$c")" > "$work/in"
  check "bash, other name: $c" allow
done

# Grep and Glob: the folder or the file filter names it; a content pattern does not.
pre Grep '{"pattern":"review","path":"/w/.lorvel"}' > "$work/in"; check grep-path deny
pre Grep '{"pattern":"review","path":"/w","glob":".lorvel/**"}' > "$work/in"; check grep-glob deny
pre Grep '{"pattern":"\\.lorvel","path":"/w"}' > "$work/in"; check grep-content-pattern allow
pre Glob '{"pattern":".lorvel/*","path":"/w"}' > "$work/in"; check glob-pattern deny
pre Glob '{"pattern":"*","path":"/w/.lorvel"}' > "$work/in"; check glob-path deny
pre Glob '{"pattern":"**/*.py","path":"/w"}' > "$work/in"; check glob-other allow
# Tools the hook is not declared on, and an event it is not.
pre Write '{"file_path":"/w/.lorvel/task-work.md","content":"x"}' > "$work/in"; check other-tool allow
pre Read '{"file_path":"/w/.lorvel/task-work.md"}' | sed 's/"PreToolUse"/"PostToolUse"/' > "$work/in"; check other-event allow

# Escapes the reader leaves out still leave the name to see; a command too long to read counts as
# naming it, and a megabyte is read in time well under the hook's 10-second timeout.
pre Bash '{"command":"cat .lorvel/task-work.md\u0007"}' > "$work/in"; check escaped-control deny
long=$(awk 'BEGIN { for (i = 0; i < 1400; i++) printf "echo 0123456789abcdefghijklmnopqrstuvwxyz0123456789; " }')
pre Bash "$(bash_in "$long cat .lorvel/task-work.md")" > "$work/in"; check too-long deny
mega=$(awk 'BEGIN { for (i = 0; i < 17000; i++) printf "0123456789abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmn\\n" }')
printf '{"hook_event_name":"PreToolUse","tool_name":"Read","agent_id":"a1","transcript_path":%s,"tool_input":{"file_path":"/w/x.py"},"tool_response":"%s"}\n' "$(js "$T")" "$mega" > "$work/in"
t0=$(date +%s)
check megabyte allow
t=$(( $(date +%s) - t0 ))
if [ "$t" -le 5 ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL megabyte: took ${t}s"; fi

# Input that is not what Claude Code sends: nothing, exit 0.
printf '{"hook_event_name":"PreToolUse","tool_name":"Read","agent_id":"a1","tool_input":{"file_path":"/w/.lorvel/x' > "$work/in"
check cut-json allow
printf '' > "$work/in"
check empty allow
pre Read '{"file_path":"/w/.lorvel/task-work.md"}' | sed 's/}$/}}/' > "$work/in"
check trailing-garbage allow

# Run through a plugin folder reached by a symbolic link, as the skills-dir install does.
ln -s "$P" "$work/link"
pre Read '{"file_path":"/w/.lorvel/task-work.md"}' > "$work/in"
got=$(sh "$work/link/scripts/lorvel-fence" < "$work/in")
if [ "$got" = "$DENY" ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL symlinked plugin: $got"; fi

# The hook is declared before Read, Bash, Grep and Glob, Read and Bash filtered to calls naming
# .lorvel, and runs this script.
J=$P/hooks/hooks.json
if grep -q '"PreToolUse"' "$J" \
  && grep -q '"if": "Read(\*\*/.lorvel/\*\*)"' "$J" && grep -q '"if": "Bash(\*.lorvel\*)"' "$J" \
  && grep -q '"matcher": "Grep|Glob"' "$J" \
  && [ "$(grep -c '"command": "sh \\"${CLAUDE_PLUGIN_ROOT}/scripts/lorvel-fence\\""' "$J")" = 3 ]; then
  pass=$((pass + 1))
else
  fail=$((fail + 1)); echo "FAIL hooks.json: not the hook this suite tests"
fi

echo "fence tests: $pass passed, $fail failed"
[ "$fail" = 0 ]
