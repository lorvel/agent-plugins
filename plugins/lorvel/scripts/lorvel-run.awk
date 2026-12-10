# The reader of a session's transcript that the plugin's hooks share: one JSON object a line, as
# Claude Code writes it. A hook's own awk file runs with this one and passes each line, in order, to
# run_line(). After the lines it has passed:
#
#   run_open  1 when the session has called /lorvel:task-work, and no log_progress call since the
#             latest such call closed or dropped a task, which ends that run;
#   run_args  that call's arguments, typed by the user (<command-args>) or passed by the model to
#             the Skill tool ("args"), with each \n and \t a space, between two spaces: so a flag
#             is " --auto ", never part of a longer word;
#   run_ref   the first word of them that is a task ref, in capitals, even with a comma or a full
#             stop after it; run_uuid the first task id in them, only when they hold no ref: the
#             task the run names is the ref, or else the id, or none;
#   run_ep    the entrypoint Claude Code wrote on the latest line that has one — "cli" in a
#             terminal, "claude-desktop" in the app, "sdk-cli" under claude -p — and run_inh 1 when
#             that line says it was inherited from the session that started this one;
#   run_ship  "auto" when lorvel-ship's message for the latest get_task of the run's task says
#             Auto applies to this run, as its hook_additional_context attachment holds it; "" when
#             it said anything else, or nothing. A get_task whose task_id names another task
#             leaves it as it was, and so does a message about another task than the run names.
#
# Only a line of the conversation counts: a message or an attachment, which Claude Code writes
# opening with "parentUuid". Other lines are not events, and some copy messages again later: an
# api-request-blob holds a request's raw messages, a queue-operation a prompt typed while Claude
# worked. Read as events, they would start a run again with the arguments of whatever command
# comes first in them, or count a get_task twice.
#
# What it looks for sits at the top level of a JSON object, where quotes are bare; quoted inside
# any string, as a message or a command's output can quote them, they would be \". A command the
# user typed opens the content of their message; a tool's result never does. A subagent's
# messages go to a file of their own, or here are marked "isSidechain":true, and are skipped.

BEGIN {
  RUN_EVENT = "{\"parentUuid\":"
  RUN_MARK = "<command-message>lorvel:task-work</command-message>"
  RUN_TYPED1 = "\"message\":{\"role\":\"user\",\"content\":\"" RUN_MARK
  RUN_TYPED2 = "\"message\":{\"role\":\"user\",\"content\":[{\"type\":\"text\",\"text\":\"" RUN_MARK
  RUN_SKILL = "\"skill\":\"lorvel:task-work\""
  RUN_HOOK = "\"attachment\":{\"type\":\"hook_additional_context\","
  # The opening of every message lorvel-ship writes, and of the one that lets a run ship.
  SHIP_OPEN = ", checked by the lorvel plugin: "
  SHIP_AUTO = "Auto applies to this run."
  # Spelled out: not every awk reads a count such as {8} in a regular expression.
  run_h = "[0-9a-fA-F]"
  RUN_UUID = run_h run_h run_h run_h run_h run_h run_h run_h "-" run_h run_h run_h run_h "-" run_h run_h run_h run_h "-" run_h run_h run_h run_h "-" run_h run_h run_h run_h run_h run_h run_h run_h run_h run_h run_h run_h
  RUN_REF = "^[A-Za-z][A-Za-z0-9]*-[0-9]+$"
}

function run_line(l,   assistant, k, i) {
  if (substr(l, 1, length(RUN_EVENT)) != RUN_EVENT) return
  if (index(l, "\"isSidechain\":true")) return
  run_entrypoint(l)
  assistant = index(l, "\"role\":\"assistant\"")
  i = index(l, RUN_TYPED1)
  if (!i) i = index(l, RUN_TYPED2)
  if (i) run_call(run_between(substr(l, i), "<command-args>", "</command-args>"))
  else if (assistant && index(l, RUN_SKILL)) run_call(run_string_after(l, "\"args\":\""))
  if (!run_open) return
  if (assistant && run_ends(l)) { run_open = 0; return }
  if (assistant && run_reads(l)) run_ship = ""
  if (index(l, RUN_HOOK) && match(l, /[[,]"Ship mode of [A-Z][A-Z0-9]*-[0-9]+, checked by the lorvel plugin: /)) {
    k = substr(l, RSTART + 15, RLENGTH - 15 - length(SHIP_OPEN))
    if (run_ref != "" ? k == run_ref : run_uuid != "")
      run_ship = substr(l, RSTART + RLENGTH, length(SHIP_AUTO)) == SHIP_AUTO ? "auto" : ""
  }
}

function run_call(a,   n, w, i, t) {
  gsub(/\\[nt]/, " ", a)
  gsub(/[ \t]+/, " ", a)
  run_args = " " a " "
  run_open = 1
  run_ship = ""
  run_ref = ""
  run_uuid = ""
  n = split(a, w, " ")
  for (i = 1; i <= n && run_ref == ""; i++) {
    t = w[i]
    sub(/[,.;:!?]+$/, "", t)
    if (t ~ RUN_REF) run_ref = toupper(t)
  }
  if (run_ref == "" && match(a, RUN_UUID)) run_uuid = tolower(substr(a, RSTART, RLENGTH))
}

# The entrypoint is one of the last keys Claude Code writes on a line, after anything a tool
# returned; the last one on the line is its own.
function run_entrypoint(l,   rest, v, f) {
  rest = l
  f = 0
  while (match(rest, /"entrypoint":"[^"\\]*"/)) {
    v = substr(rest, RSTART + 14, RLENGTH - 15)
    rest = substr(rest, RSTART + RLENGTH)
    f = 1
  }
  if (!f) return
  run_ep = v
  run_inh = substr(rest, 1, 27) == ",\"entrypointInherited\":true"
}

# A log_progress tool_use that moves a task to completed or dropped, by category or by def.
function run_ends(l,   rest, v) {
  rest = run_input(l, "log_progress")
  if (rest == "") return 0
  v = run_field(rest, "status", "^[a-z][a-z0-9_]*\"")
  if (v == "completed" || v == "dropped") return 1
  v = run_field(rest, "status_slug", "^[a-z][a-z0-9_]*\"")
  return v == "completed" || v == "dropped"
}

# A get_task tool_use that may read the run's task: one whose task_id is not plainly another's.
function run_reads(l,   rest, v) {
  rest = run_input(l, "get_task")
  if (rest == "") return 0
  v = run_field(rest, "task_id", "^[A-Za-z0-9-]*\"")
  if (v ~ RUN_REF && run_ref != "" && toupper(v) != run_ref) return 0
  if (v ~ ("^" RUN_UUID "$") && run_uuid != "" && tolower(v) != run_uuid) return 0
  return 1
}

# The input of a tool_use calling that tool of an MCP server, up to the call's "caller"; "" if the
# line is no such call.
function run_input(l, tool,   i, rest) {
  if (!index(l, "{\"type\":\"tool_use\",")) return ""
  if (!match(l, "\"name\":\"mcp__[^\"]*__" tool "\",\"input\":\\{")) return ""
  rest = substr(l, RSTART + RLENGTH)
  i = index(rest, "\"caller\":")
  if (i) rest = substr(rest, 1, i - 1)
  return rest == "" ? " " : rest
}

function run_field(s, k, re,   i) {
  i = index(s, "\"" k "\":\"")
  if (!i) return ""
  s = substr(s, i + length(k) + 4)
  return match(s, re) ? substr(s, 1, RLENGTH - 1) : ""
}

function run_between(l, from, upto,   i, s) {
  i = index(l, from)
  if (!i) return ""
  s = substr(l, i + length(from))
  i = index(s, upto)
  return i ? substr(s, 1, i - 1) : ""
}

function run_string_after(l, from,   i, s) {
  i = index(l, from)
  if (!i) return ""
  s = substr(l, i + length(from))
  return match(s, /^([^"\\]|\\.)*/) ? substr(s, 1, RLENGTH) : ""
}
