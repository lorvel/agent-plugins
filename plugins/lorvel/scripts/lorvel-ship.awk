# Reads the JSON a PostToolUse hook gets on standard input and prints six lines when the call it
# reports is one of the main conversation's get_task calls and the response is a task with a Ship
# mode: the word "task", the session's transcript path, the task's ref, its id, its Ship mode
# ("auto" or "manual"), and the ref of the parent holding it at manual, or "-" for none. Prints
# nothing otherwise. lorvel-ship is the only thing that runs it, after lorvel-json.awk, with
# LC_ALL=C.
#
# The response is the text of the call's result, itself JSON: it is read a second time, through
# the same reader, for the task's own fields only — the top-level ref, id, ship_mode and
# ship_mode_held_by.ref, never a subtask's. A response of any other shape, one the reader gives up
# on, or one longer than its cap prints nothing: the hook then says nothing, and STOP-3 stays on.
#
# A subagent's call carries an agent_id; the main conversation's does not. Any agent_id, even an
# empty one, prints nothing.

BEGIN {
  # A task's body, plan and the newest part of its log, with its subtasks, in bytes.
  cap = 1000000
  h = "[0-9a-f]"
  UUID = "^" h h h h h h h h "-" h h h h "-" h h h h "-" h h h h "-" h h h h h h h h h h h h "$"
  REF = "^[A-Z][A-Z0-9]*-[0-9]+$"
}

END {
  if (!json_read()) exit
  if (event != "PostToolUse" || has_agent || tool !~ /^mcp__.+__get_task$/) exit
  if (t == "" || t ~ /[\n\t]/ || texts != 1 || text == "") exit
  s = text
  bad = 0
  second = 1
  if (!json_read() || odd2) exit
  if (ref !~ REF || id !~ UUID || (mode != "auto" && mode != "manual")) exit
  if (held == "") held = "-"
  else if (held !~ REF) exit
  print "task"
  print t
  print ref
  print id
  print mode
  print held
}

# lorvel-json.awk keeps its read position in the global p, so these name their argument key.
function kept(key) {
  if (second) return key == ".ref" || key == ".id" || key == ".ship_mode" || key == ".ship_mode_held_by.ref"
  return key == ".hook_event_name" || key == ".tool_name" || key == ".agent_id" || key == ".transcript_path" ||
    key == ".tool_response[].text"
}

function got(key, v) {
  if (second) {
    if (odd) { odd2 = 1; return }
    if (key == ".ref") ref = v
    else if (key == ".id") id = v
    else if (key == ".ship_mode") mode = v
    else held = v
    return
  }
  if (key == ".agent_id") { has_agent = 1; return }
  if (key == ".tool_response[].text") texts++
  if (odd) return
  if (key == ".hook_event_name") event = v
  else if (key == ".tool_name") tool = v
  else if (key == ".transcript_path") t = v
  else text = v
}
