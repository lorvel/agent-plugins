# Reads a session's transcript, one JSON object a line as Claude Code writes it, up to the line of
# the call whose id is in `id`, and prints "show" when that call belongs to a run of
# /lorvel:task-work with --auto:
#
#   - the latest call to /lorvel:task-work before that line carries --auto, typed by the user
#     (<command-args>) or passed by the model to the Skill tool ("args");
#   - since that call, the model has not closed or dropped a task through log_progress: that ends
#     the run, and what the session logs after it is no hand-over.
#
# Prints nothing otherwise, and nothing when it never reaches the line of the call.
# lorvel-handover is the only thing that runs it, with LC_ALL=C.
#
# What it looks for sits at the top level of a JSON object, where quotes are bare; quoted inside
# any string, as a message or a command's output can quote them, they would be \". A subagent's
# messages go to a file of their own, or here are marked "isSidechain":true.

BEGIN {
  TYPED1 = "\"content\":\"<command-message>lorvel:task-work</command-message>"
  TYPED2 = "\"text\":\"<command-message>lorvel:task-work</command-message>"
  SKILL = "\"skill\":\"lorvel:task-work\""
  if (id !~ /^[A-Za-z0-9_-]+$/) exit
  THIS = "\"id\":\"" id "\""
}

index($0, "\"isSidechain\":true") { next }

{
  here = index($0, THIS)
  line = here ? substr($0, 1, here - 1) : $0
  assistant = index(line, "\"role\":\"assistant\"")

  if (index(line, TYPED1) || index(line, TYPED2)) call(args_between(line, "<command-args>", "</command-args>"))
  else if (assistant && index(line, SKILL)) call(json_string_after(line, "\"args\":\""))
  if (assistant && ends(line)) auto = 0

  if (here) {
    found = 1
    exit
  }
}

END {
  if (found && auto) print "show"
}

function call(a) {
  gsub(/\\[nt]/, " ", a)
  auto = (" " a " ") ~ / --auto /
}

# A log_progress tool_use that moves a task to completed or dropped, by category or by def.
function ends(l,   i, rest, v) {
  if (!index(l, "{\"type\":\"tool_use\",")) return 0
  if (!match(l, /"name":"mcp__[^"]*__log_progress","input":\{/)) return 0
  rest = substr(l, RSTART + RLENGTH)
  i = index(rest, "\"caller\":")
  if (i) rest = substr(rest, 1, i - 1)
  v = field(rest, "status")
  if (v == "completed" || v == "dropped") return 1
  v = field(rest, "status_slug")
  return v == "completed" || v == "dropped"
}

function field(s, k,   i) {
  i = index(s, "\"" k "\":\"")
  if (!i) return ""
  s = substr(s, i + length(k) + 4)
  return match(s, /^[a-z][a-z0-9_]*"/) ? substr(s, 1, RLENGTH - 1) : ""
}

function args_between(l, from, upto,   i, s) {
  i = index(l, from)
  if (!i) return ""
  s = substr(l, i + length(from))
  i = index(s, upto)
  return i ? substr(s, 1, i - 1) : ""
}

function json_string_after(l, from,   i, s) {
  i = index(l, from)
  if (!i) return ""
  s = substr(l, i + length(from))
  return match(s, /^([^"\\]|\\.)*/) ? substr(s, 1, RLENGTH) : ""
}
