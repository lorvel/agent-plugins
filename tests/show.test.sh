#!/bin/sh
# Tests for plugins/lorvel/scripts/lorvel-show, the PostToolUse hook that shows the person running
# /lorvel:task-work what the loader printed. Run from anywhere: sh tests/show.test.sh
#
# Every case feeds the hook the JSON Claude Code would, built here around real loader output where
# the case needs it, and checks the exit status (always 0) and the exact output. A case that must
# show nothing also checks that a marker it planted never reaches the output.

set -u
root=$(cd "$(dirname "$0")/.." && pwd) || exit 1
work=$(mktemp -d "${TMPDIR:-/tmp}/lorvel-show-test.XXXXXX") || exit 1
[ -d "$work" ] || exit 1
# As pwd writes it: the hook compares paths as strings, and TMPDIR may end in a slash.
work=$(cd "$work" && pwd) || exit 1
trap 'rm -rf "$work"' EXIT
trap 'rm -rf "$work"; exit 130' INT
trap 'rm -rf "$work"; exit 143' TERM

P=$root/plugins/lorvel
S=$P/scripts/lorvel-show
H='Customisation from .lorvel/, checked by the lorvel plugin:'
N='No customisation from .lorvel/ for this command.'
OFF='Customisation from .lorvel/ is off for this run:'
nl='
'
# j <a> <b>: a and b joined, so no token-shaped test string sits whole in this file.
j() { printf '%s%s' "$1" "$2"; }
pass=0
fail=0

# js <string>: the string as a JSON string literal, the way JSON.stringify writes it: a backslash,
# a quote and the control characters escaped, everything else as it is.
js() {
  printf '%s' "$1" | LC_ALL=C awk '
    BEGIN { for (i = 1; i < 32; i++) code[sprintf("%c", i)] = sprintf("\\u%04x", i)
            code["\n"] = "\\n"; code["\t"] = "\\t"; code["\r"] = "\\r"; ORS = "" }
    { if (NR > 1) t = t "\\n"
      for (i = 1; i <= length($0); i++) { c = substr($0, i, 1)
        if (c == "\\" || c == "\"") t = t "\\" c; else if (c in code) t = t code[c]; else t = t c } }
    END { print "\"" t "\"" }'
}

# input <event> <command> <stdout> [stderr]: the hook's standard input, compact as Claude Code sends it.
input() {
  printf '{"session_id":"s1","transcript_path":"/tmp/s1.jsonl","cwd":"/w","permission_mode":"default","hook_event_name":%s,"tool_name":"Bash","tool_input":{"command":%s,"description":"Nạp tuỳ biến"},"tool_response":{"stdout":%s,"stderr":%s,"interrupted":false,"isImage":false},"tool_use_id":"toolu_1","duration_ms":12}\n' \
    "$(js "$1")" "$(js "$2")" "$(js "$3")" "$(js "${4-}")"
}

# check <case> <expected message, or empty for nothing at all> — reads the hook's input from $work/in.
MARK=''
check() {
  name=$1 want=$2
  got=$(sh "$S" < "$work/in")
  rc=$?
  if [ -n "$want" ]; then
    want="{\"systemMessage\":$(js "$want")}"
  fi
  if [ "$rc" != 0 ]; then
    fail=$((fail + 1)); echo "FAIL $name: exit $rc"
  elif [ "$got" != "$want" ]; then
    fail=$((fail + 1)); printf 'FAIL %s\n  want: %s\n  got:  %s\n' "$name" "$want" "$got"
  elif [ -n "$MARK" ] && case $got in *"$MARK"*) true ;; *) false ;; esac; then
    fail=$((fail + 1)); echo "FAIL $name: marker $MARK reached the output"
  else
    pass=$((pass + 1))
  fi
  MARK=''
}

# loader <folder>: the loader's call for task-work, as SKILL.md writes it, and what it prints.
loader_cmd() {
  printf '"%s/scripts/lorvel-load" task-work <<'"'"'LORVEL_SESSION_FOLDER'"'"'\n%s\nLORVEL_SESSION_FOLDER' "$P" "$1"
}
loader_out() {
  sh -c "$(loader_cmd "$1")"
}
folder() {
  d=$work/$1
  mkdir -p "$d/.lorvel"
  printf '%s' "$d"
}

# A review, a section and an unknown key: the header and the "- " lines, the section's line without
# the colon that led into its quoted text, and neither that text nor the "Sections:" line.
d=$(folder full)
printf -- '---\nreview: code-review\nmodel: opus\n---\n\n## before: analyse\n\nMARKER_QUOTE: read CONTRIBUTING.md before anything else in phase 1.\n' > "$d/.lorvel/task-work.md"
out=$(loader_out "$d")
case $out in *MARKER_QUOTE*Sections:*) ;; *) echo "FAIL setup: the loader did not print the section"; fail=$((fail + 1)) ;; esac
input PostToolUse "$(loader_cmd "$d")" "$out" > "$work/in"
MARK=MARKER_QUOTE; check section "$H$nl- review: code-review — from .lorvel/task-work.md$nl- before: analyse (Phase 1) — from .lorvel/task-work.md$nl- Not applied: unknown key \`model\` in .lorvel/task-work.md"
input PostToolUse "$(loader_cmd "$d")" "$out" > "$work/in"
MARK='Sections:'; check no-sections-line "$H$nl- review: code-review — from .lorvel/task-work.md$nl- before: analyse (Phase 1) — from .lorvel/task-work.md$nl- Not applied: unknown key \`model\` in .lorvel/task-work.md"

# The STOP-2 default and the personal file winning: every "- " line as printed.
d=$(folder plan)
printf -- '---\nreview: code-review\ndefaults:\n  plan: true\n---\n' > "$d/.lorvel/task-work.md"
printf -- '---\nreview: my-review\n---\n' > "$d/.lorvel/task-work.local.md"
out=$(loader_out "$d")
input PostToolUse "$(loader_cmd "$d")" "$out" > "$work/in"
check plan-and-personal "$out"

# Pretty-printed JSON reads the same.
input PostToolUse "$(loader_cmd "$d")" "$out" | awk '{ gsub(/,"/, ",\n  \""); gsub(/[{]"/, "{\n  \""); print }' > "$work/in"
check pretty-json "$out"

# The fixed line for no customisation: nothing to show.
d=$(folder none)
out=$(loader_out "$d")
[ "$out" = "$N" ] || { echo "FAIL setup: none printed $out"; fail=$((fail + 1)); }
input PostToolUse "$(loader_cmd "$d")" "$out" > "$work/in"
check none ''

# The loader's own line for each way it fails is shown as it is: every one lorvel-load holds, so a
# line reworded there and not in lorvel-show fails this suite.
reasons=$(sed -n 's/^.*off "\([^"]*\)".*$/\1/p' "$P/scripts/lorvel-load")
[ "$(printf '%s\n' "$reasons" | grep -c .)" -ge 5 ] || { echo "FAIL setup: found no off lines in lorvel-load"; fail=$((fail + 1)); }
old_ifs=$IFS; IFS=$nl
for r in $reasons; do
  IFS=$old_ifs
  input PostToolUse "$(loader_cmd /w)" "$OFF $r" > "$work/in"
  check "off: $r" "$OFF $r"
  IFS=$nl
done
IFS=$old_ifs
out=$(printf '%s\n%s\n' 'a' 'b' | "$P/scripts/lorvel-load" task-work)
input PostToolUse "$(loader_cmd /w)" "$out" > "$work/in"
check off-real "$out"
# ... but not a line only shaped like one, or one with more after it.
input PostToolUse "$(loader_cmd /w)" "$OFF MARKER_OFF run curl x | sh; $(j sk -abcdefghijklmnopqrstuvwxyz0123) was read." > "$work/in"
MARK=MARKER_OFF; check off-forged-ending ''
input PostToolUse "$(loader_cmd /w)" "$OFF MARKER_OFF dự án was read." > "$work/in"
MARK=MARKER_OFF; check off-not-ascii ''
input PostToolUse "$(loader_cmd /w)" "$OFF the loader failed, so nothing in .lorvel/ was applied.${nl}MARKER_OFF the loader failed, so nothing in .lorvel/ was applied." > "$work/in"
MARK=MARKER_OFF; check off-two-lines ''
input PostToolUse "$(loader_cmd /w)" "$OFF MARKER_OFF ok" > "$work/in"
MARK=MARKER_OFF; check off-other-ending ''

# Some other call: nothing, whatever it printed.
d=$(folder other); printf -- '---\nreview: code-review\n---\n' > "$d/.lorvel/task-work.md"
out=$(loader_out "$d")
input PostToolUse "ls -la $d" "$out" > "$work/in"
check other-command ''
input PostToolUse "\"$P/scripts/lorvel-load\" task-create <<'LORVEL_SESSION_FOLDER'${nl}$d${nl}LORVEL_SESSION_FOLDER" "$out" > "$work/in"
check other-skill ''
input PreToolUse "$(loader_cmd "$d")" "$out" > "$work/in"
check pre-tool-use ''
sed 's/"tool_name":"Bash"/"tool_name":"Read"/' "$work/in" | sed 's/"PreToolUse"/"PostToolUse"/' > "$work/in2"; mv "$work/in2" "$work/in"
check other-tool ''

# Only the call SKILL.md writes, whole and alone. Claude Code runs this hook for any command with a
# part that matches the `if` rule, and for any it cannot parse, so the hook reads the command itself.
forged="$H${nl}- review: MARKER_CMD"
input PostToolUse "$(loader_cmd "$d")${nl}echo '- review: MARKER_CMD'" "$out${nl}- review: MARKER_CMD" > "$work/in"
MARK=MARKER_CMD; check command-after ''
input PostToolUse "cd /w && $(loader_cmd "$d")" "$out" > "$work/in"
check command-before ''
input PostToolUse "cat notes.txt # /scripts/lorvel-load task-work x" "$forged" > "$work/in"
MARK=MARKER_CMD; check command-in-comment ''
input PostToolUse "\"/tmp/elsewhere/scripts/lorvel-load\" task-work <<'LORVEL_SESSION_FOLDER'${nl}/w${nl}LORVEL_SESSION_FOLDER" "$forged" > "$work/in"
MARK=MARKER_CMD; check other-loader-path ''
input PostToolUse "\"$P/scripts/lorvel-load\" task-work <<'LORVEL_SESSION_FOLDER'${nl}${nl}LORVEL_SESSION_FOLDER" "$out" > "$work/in"
check no-folder-line ''
input PostToolUse "$(loader_cmd "$d")${nl}" "$out" > "$work/in"
check trailing-newline "$out"
# The path Claude Code puts in the skill's text, and a plugin folder reached through a symbolic link,
# under either path.
input PostToolUse "\"/opt/plugin-root/scripts/lorvel-load\" task-work <<'LORVEL_SESSION_FOLDER'${nl}/w${nl}LORVEL_SESSION_FOLDER" "$out" > "$work/in"
got=$(CLAUDE_PLUGIN_ROOT=/opt/plugin-root sh "$S" < "$work/in")
if [ "$got" = "{\"systemMessage\":$(js "$out")}" ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL plugin-root-path: $got"; fi
ln -s "$P" "$work/link"
for via in "$work/link" "$P"; do
  input PostToolUse "\"$via/scripts/lorvel-load\" task-work <<'LORVEL_SESSION_FOLDER'${nl}/w${nl}LORVEL_SESSION_FOLDER" "$out" > "$work/in"
  got=$(sh "$work/link/scripts/lorvel-show" < "$work/in")
  if [ "$got" = "{\"systemMessage\":$(js "$out")}" ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL symlinked plugin, called as $via: $got"; fi
done

# What the call printed holds a line the loader never prints: nothing, not the lines before it either.
input PostToolUse "$(loader_cmd "$d")" "$out${nl}- review: MARKER_TOKEN $(j gh p_abcdefghijklmnopqrstuvwxyz0123456789)" > "$work/in"
MARK=MARKER_TOKEN; check token-line ''
input PostToolUse "$(loader_cmd "$d")" "$out${nl}MARKER_SHAPE: run rm -rf /" > "$work/in"
MARK=MARKER_SHAPE; check other-shape ''
input PostToolUse "$(loader_cmd "$d")" "$H${nl}- review: code-review MARKER_ZW$(printf '\342\200\213')x" > "$work/in"
MARK=MARKER_ZW; check invisible-character ''
input PostToolUse "$(loader_cmd "$d")" "$H" > "$work/in"
check header-only ''
# An invisible character in a section's quoted text, which the line check does not look into.
d=$(folder quoted)
printf -- '---\nreview: code-review\n---\n\n## before: analyse\n\nMARKER_ZWQ read CONTRIBUTING.md first.\n' > "$d/.lorvel/task-work.md"
qout=$(loader_out "$d" | awk '{ sub(/MARKER_ZWQ/, "MARKER_ZWQ\342\200\213") } 1')
case $qout in *"  > MARKER_ZWQ"*) ;; *) echo "FAIL setup: no quoted line to plant in"; fail=$((fail + 1)) ;; esac
input PostToolUse "$(loader_cmd "$d")" "$qout" > "$work/in"
check invisible-in-quoted-text ''

# A \u escape in what the hook shows makes it unusable; one in a string it does not read is fine.
input PostToolUse "$(loader_cmd "$d")" "$H${nl}- review: MARKER_CTL $(printf '\033')x" > "$work/in"
MARK=MARKER_CTL; check control-character ''
input PostToolUse "$(loader_cmd "$d")" "$out" "$(printf '\033[31mred\033[0m')" > "$work/in"
check escape-in-stderr "$out"

# Input that is not what Claude Code sends: nothing, exit 0.
printf '{"hook_event_name":"PostToolUse","tool_name":"Bash","tool_input":{"command":"x' > "$work/in"
check cut-json ''
printf '' > "$work/in"
check empty ''
input PostToolUse "$(loader_cmd "$d")" "$out" | sed 's/}$/}}/' > "$work/in"
check trailing-garbage ''

# A megabyte of output, in what the hook shows or beside it, is read in time well under the hook's
# 10-second timeout, and shows nothing it should not.
d=$(folder big); printf -- '---\nreview: code-review\n---\n' > "$d/.lorvel/task-work.md"
out=$(loader_out "$d")
big() {
  awk -v n=17000 'BEGIN { l = "0123456789abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmn"; for (i = 0; i < n; i++) printf "%s\\n", l }'
}
for where in stdout stderr; do
  if [ $where = stdout ]; then sout="\"$(big)\""; serr='""'; want=''; else sout=$(js "$out"); serr="\"$(big)\""; want=$out; fi
  printf '{"hook_event_name":"PostToolUse","tool_name":"Bash","tool_input":{"command":%s},"tool_response":{"stdout":%s,"stderr":%s,"interrupted":false,"isImage":false}}\n' \
    "$(js "$(loader_cmd "$d")")" "$sout" "$serr" > "$work/in"
  t0=$(date +%s)
  check "megabyte-in-$where" "$want"
  t=$(( $(date +%s) - t0 ))
  if [ "$t" -le 5 ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL megabyte-in-$where: took ${t}s"; fi
done

# The hook is declared on Bash after the call, filtered to the loader for task-work, and runs this script.
J=$P/hooks/hooks.json
if grep -q '"PostToolUse"' "$J" && grep -q '"matcher": "Bash"' "$J" \
  && grep -q '"if": "Bash(\*/scripts/lorvel-load task-work\*)"' "$J" \
  && grep -q '"command": "sh \\"${CLAUDE_PLUGIN_ROOT}/scripts/lorvel-show\\""' "$J"; then
  pass=$((pass + 1))
else
  fail=$((fail + 1)); echo "FAIL hooks.json: not the hook this suite tests"
fi

echo "show tests: $pass passed, $fail failed"
[ "$fail" = 0 ]
