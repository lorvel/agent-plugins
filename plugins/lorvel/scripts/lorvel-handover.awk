# Reads the JSON a PostToolUse hook gets on standard input and prints four lines when the call it
# reports is one of the main conversation's log_progress calls that move a task to a def of its
# own — the move /lorvel:task-work makes at phase 5, to its def for work done, not yet live — with
# a note: the word "show", the session's transcript path, the id of the call, then the message to
# show the user, as a JSON string's text on one line. Prints nothing otherwise.
# lorvel-handover is the only thing that runs it, after lorvel-json.awk, with LC_ALL=C.
#
# The message is that note, which reference/building.md tells Claude to write as its hand-over,
# under a line saying where it comes from, and over the task's link. In the note, a link written
# lorvel://ku/… or lorvel://task/…, as Lorvel stores them, becomes the webapp link it stands for,
# built from the task's own link in the call's response: in chat, lorvel:// leads nowhere. With no
# such link in the response, nothing is shown: the call may have failed. A note longer than `most` bytes is cut
# at a line break, with a line saying so.
#
# Whether this run is one of /lorvel:task-work with --auto is for lorvel-handover-scan.awk to tell
# from the transcript.
#
# A subagent's call carries an agent_id; the main conversation's does not. Any agent_id, even an
# empty one, prints nothing. A move by category, or to in_progress, completed or dropped, is not
# that move.

BEGIN {
  most = 6000
  for (i = 1; i < 32; i++) esc_c[sprintf("%c", i)] = sprintf("\\u%04x", i)
  esc_c["\n"] = "\\n"
  esc_c["\t"] = "\\t"
  esc_c["\r"] = "\\r"
  esc_c["\\"] = "\\\\"
  esc_c["\""] = "\\\""
  # Spelled out: not every awk reads a count such as {8} in a regular expression.
  h = "[0-9a-f]"
  uuid = h h h h h h h h "-" h h h h "-" h h h h "-" h h h h "-" h h h h h h h h h h h h
  LINK = "lorvel://(ku/" uuid "|task/(" uuid "|[A-Z][A-Z0-9]*-[0-9]+))"
}

END {
  if (!json_read()) exit
  if (event != "PostToolUse" || has_agent || tool !~ /^mcp__.+__log_progress$/) exit
  if (slug !~ /^[a-z][a-z0-9_]*$/ || slug == "in_progress" || slug == "completed" || slug == "dropped") exit
  if (note !~ /[^ \t\n\r]/) exit
  if (t == "" || t ~ /[\n\t]/ || id !~ /^[A-Za-z0-9_-]+$/) exit
  # No task link in the response: the call may have failed, or answered in a shape this does not know.
  if (url == "") exit
  print "show"
  print t
  print id
  print json_text(message())
}

function message(   m, i, head) {
  m = note
  if (length(m) > most) {
    m = substr(m, 1, most)
    # A line break, or else a space: neither is ever part of a character of several bytes.
    i = last_of(m, "\n")
    if (i <= 1) i = last_of(m, " ")
    if (i > 1) m = substr(m, 1, i - 1)
    else m = ""
    m = m "\n… (cut here: the whole note is in the task's log)"
  }
  m = links(m)
  head = "Hand-over from /lorvel:task-work --auto, as logged when the task moved to " slug " (shown by the lorvel plugin):"
  return head "\n\n" m (url != "" ? "\n\nTask: " url : "")
}

# A unit's link by its uuid, and a task's by its uuid or its ref, which the webapp also opens; any
# other lorvel:// link stays as written.
function links(s,   r, k) {
  r = ""
  while (match(s, LINK)) {
    k = substr(s, RSTART + 9, RLENGTH - 9)
    r = r substr(s, 1, RSTART - 1) base (substr(k, 1, 3) == "ku/" ? "knowledge/" substr(k, 4) : "tasks/" substr(k, 6))
    s = substr(s, RSTART + RLENGTH)
  }
  return r s
}

function last_of(s, c,   i, j) {
  i = 0
  while ((j = index(substr(s, i + 1), c)) > 0) i += j
  return i
}

function json_text(s,   r, i, c) {
  r = ""
  for (i = 1; i <= length(s); i++) {
    c = substr(s, i, 1)
    r = r ((c in esc_c) ? esc_c[c] : c)
  }
  return r
}

# lorvel-json.awk keeps its read position in the global p, so these name their argument key.
function kept(key) {
  return key == ".hook_event_name" || key == ".tool_name" || key == ".agent_id" || key == ".transcript_path" ||
    key == ".tool_use_id" || key == ".tool_input.status_slug" || key == ".tool_input.note" ||
    key == ".tool_response[].text"
}

# The note and the response may hold a character the reader leaves out (odd): what is left is
# still the text to show. Nothing else that is odd is used.
function got(key, v) {
  if (key == ".agent_id") { has_agent = 1; return }
  if (key == ".tool_input.note") { if (!big) note = v; return }
  if (key == ".tool_response[].text") { if (url == "") task_url(v); return }
  if (odd) return
  if (key == ".hook_event_name") event = v
  else if (key == ".tool_name") tool = v
  else if (key == ".transcript_path") t = v
  else if (key == ".tool_use_id") id = v
  else if (key == ".tool_input.status_slug") slug = v
}

# The task's webapp link in log_progress's response, "url": "https://…/tasks/<id>", and the
# project's root above it.
function task_url(v,   u) {
  if (!match(v, /"url": *"https:\/\/[A-Za-z0-9.:-]+\/[A-Za-z0-9\/_.-]*\/tasks\/[A-Za-z0-9-]+"/)) return
  u = substr(v, RSTART, RLENGTH)
  sub(/^"url": *"/, "", u)
  sub(/"$/, "", u)
  url = u
  base = u
  sub(/tasks\/[A-Za-z0-9-]+$/, "", base)
}
