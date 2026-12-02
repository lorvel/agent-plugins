# Reads the JSON a PreToolUse hook gets on standard input and prints two lines — the word "check",
# then the session's transcript path — when the call it reports is a subagent's, opens or lists
# something in .lorvel/, and is not one of the checks for the files by name that the plugin's
# commands write. Prints nothing otherwise. lorvel-fence is the only thing that runs it, after
# lorvel-json.awk, with LC_ALL=C.
#
# A subagent's call carries an agent_id; the main thread's does not, and SKILL.md's loader-only rule
# already holds it. A call names .lorvel when a path or the command has ".lorvel" as a whole name,
# not part of a longer one (".lorvel-work", "x.lorvel", ".lorvelrc" do not count; ".lorvel.md"
# does, on the side of refusing). A kept string too long for the reader counts as naming it:
# nothing was read to say it does not.

END {
  if (!json_read()) exit
  if (event != "PreToolUse" || agent == "") exit
  if (tool == "Bash") hit = names(".tool_input.command") && !name_check(field[".tool_input.command"])
  else if (tool == "Read") hit = names(".tool_input.file_path")
  else if (tool == "Grep") hit = names(".tool_input.path") || names(".tool_input.glob")
  else if (tool == "Glob") hit = names(".tool_input.path") || names(".tool_input.pattern")
  if (!hit) exit
  t = field[".transcript_path"]
  if (t == "" || t ~ /[\n\t]/ || (".transcript_path" in odds)) exit
  print "check"
  print t
}

function names(path) {
  if (path in bigs) return 1
  return field[path] ~ /(^|[^A-Za-z0-9_.-])\.lorvel([^A-Za-z0-9_-]|$)/
}

# name_check(c): c is, whole and alone, a command's check for its two .lorvel/ files by name, as
# SKILL.md writes it for task-work, task-create and task-split: both in the same folder, and at
# most a line break after it.
function name_check(c,   rest, k, i, a, d, cmds) {
  if (substr(c, 1, 10) != "ls -d -- '") return 0
  rest = substr(c, 11)
  sub(/\n$/, "", rest)
  split("task-work task-create task-split", cmds, " ")
  for (k = 1; k <= 3; k++) {
    a = "/.lorvel/" cmds[k] ".md' '"
    i = index(rest, a)
    if (i < 2) continue
    d = substr(rest, 1, i - 1)
    if (d ~ /['\n]/) continue
    if (rest == d a d "/.lorvel/" cmds[k] ".local.md'") return 1
  }
  return 0
}

function kept(path) {
  return path == ".hook_event_name" || path == ".tool_name" || path == ".agent_id" || path == ".transcript_path" ||
    path == ".tool_input.command" || path == ".tool_input.file_path" || path == ".tool_input.path" ||
    path == ".tool_input.pattern" || path == ".tool_input.glob"
}

function got(path, v) {
  if (path == ".hook_event_name") { if (!odd) event = v }
  else if (path == ".tool_name") { if (!odd) tool = v }
  else if (path == ".agent_id") agent = (odd && v == "") ? "?" : v
  else {
    field[path] = v
    if (odd) odds[path] = 1
    if (big) bigs[path] = 1
  }
}
