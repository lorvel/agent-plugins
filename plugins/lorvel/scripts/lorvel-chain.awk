# Reads the JSON a PostToolUse hook gets on standard input and prints five lines when the call it
# reports is one of the main conversation's log_progress calls that closed a subtask: the word
# "chain", the session's transcript path, the id of the call, the task's ref and its id. Prints
# nothing otherwise. lorvel-chain is the only thing that runs it, after lorvel-json.awk, with
# LC_ALL=C.
#
# Closed means this call moved the task into the completed category — by category or by any def
# of it: the response says "status_changed": true, and its task's status is "completed". A move
# between two defs of that category reads the same. After the run's own close it says nothing, as
# the run ended there; only a run started on a task already closed, which the closed guard asks
# about first, can make it count as that run's close. A subtask is a task whose response
# names a parent_id. The response is the text of the call's result, itself JSON: it is read a
# second time, through the same reader, for the task's own fields only. status_changed is no
# string, which the reader never builds, so it is matched in the text instead: as a key, quoted
# bare, it cannot sit inside a string, where its quotes would be \". A response of any other
# shape, or one the reader gives up on, prints nothing.
#
# A subagent's call carries an agent_id; the main conversation's does not. Any agent_id, even an
# empty one, prints nothing.

BEGIN {
  cap = 1000000
  h = "[0-9a-f]"
  UUID = "^" h h h h h h h h "-" h h h h "-" h h h h "-" h h h h "-" h h h h h h h h h h h h "$"
  REF = "^[A-Z][A-Z0-9]*-[0-9]+$"
}

END {
  if (!json_read()) exit
  if (event != "PostToolUse" || has_agent || tool !~ /^mcp__.+__log_progress$/) exit
  if (t == "" || t ~ /[\n\t]/ || id !~ /^[A-Za-z0-9_-]+$/ || texts != 1 || text == "") exit
  if (text !~ /"status_changed": *true[ \t\r\n]*[,}]/) exit
  s = text
  bad = 0
  second = 1
  if (!json_read() || odd2) exit
  if (status != "completed" || ref !~ REF || tid !~ UUID || parent !~ UUID) exit
  print "chain"
  print t
  print id
  print ref
  print tid
}

# lorvel-json.awk keeps its read position in the global p, so these name their argument key.
function kept(key) {
  if (second) return key == ".task.ref" || key == ".task.id" || key == ".task.parent_id" || key == ".task.status"
  return key == ".hook_event_name" || key == ".tool_name" || key == ".agent_id" || key == ".transcript_path" ||
    key == ".tool_use_id" || key == ".tool_response[].text"
}

function got(key, v) {
  if (second) {
    if (odd) { odd2 = 1; return }
    if (key == ".task.ref") ref = v
    else if (key == ".task.id") tid = v
    else if (key == ".task.parent_id") parent = v
    else status = v
    return
  }
  if (key == ".agent_id") { has_agent = 1; return }
  if (key == ".tool_response[].text") texts++
  if (odd) return
  if (key == ".hook_event_name") event = v
  else if (key == ".tool_name") tool = v
  else if (key == ".transcript_path") t = v
  else if (key == ".tool_use_id") id = v
  else text = v
}
