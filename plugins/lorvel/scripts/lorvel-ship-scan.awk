# Reads a session's transcript, line by line through lorvel-run.awk, and prints what lorvel-ship
# says about the get_task call it reports, as the hook's JSON output: one text, to the person
# running the command (systemMessage) and to Claude (additionalContext). Prints nothing when the
# session is not in a run of /lorvel:task-work, when this is not the task the run's arguments name
# — its parent, read in phase 1, says nothing — or when they name none: a run started with no ref
# learns its task from the user's words, which say nothing to this file, and any task it reads
# could be a parent or a sibling. lorvel-ship is the only thing that runs it, with
# LC_ALL=C, and with ref, id, mode and held set to the task's ref, its id, its Ship mode and the
# ref of the parent holding it at manual ("" for none).
#
# The one rule of Ship mode the plugin keeps, here and nowhere else:
#
#   --manual typed, with --auto or not   Manual for this run          STOP-3 on
#   --auto typed                         the flag decides             STOP-3 off
#   Ship mode auto, a session someone    Auto applies to this run     STOP-3 off
#     reads as it runs
#   Ship mode manual, held by a parent   Manual                       STOP-3 on
#     or not
#   Ship mode auto, any other session    Auto does not apply          STOP-3 on
#
# A session someone reads as it runs is one whose latest entrypoint is "cli" or "claude-desktop",
# not inherited from another session: claude -p, the Agent SDK and a session another one started
# are not, and neither is any entrypoint not yet measured. A subagent's call never reaches this
# file. Whatever says nothing leaves STOP-3 on: SKILL.md lets Ship mode turn it off only on the
# words of SHIP_AUTO, in lorvel-run.awk.

{ run_line($0) }

END {
  if (!run_open || !mine()) exit
  m = json_text("Ship mode of " ref SHIP_OPEN verdict())
  printf "{\"systemMessage\":\"%s\",\"hookSpecificOutput\":{\"hookEventName\":\"PostToolUse\",\"additionalContext\":\"%s\"}}\n", m, m
}

function mine() {
  return run_ref != "" ? ref == run_ref : run_uuid != "" && id == run_uuid
}

function verdict(   own) {
  own = mode == "auto" ? "Auto" : held != "" ? "Manual, held there by its parent " held : "Manual"
  if (run_args ~ / --manual /)
    return "Manual for this run: --manual was typed" (run_args ~ / --auto / ? ", and it wins over --auto" : "") \
      ". STOP-3 waits for approval, whatever the task's own Ship mode (" own ")."
  if (run_args ~ / --auto /)
    return "--auto was typed for this run, and it decides: STOP-3 does not wait for approval once every gate is green. The task's own Ship mode is " own "."
  if (mode != "auto")
    return own ". STOP-3 waits for approval."
  if (!live())
    return "Auto, but it does not apply to this run: " why() ", and Ship mode applies only in a session someone reads as it runs, in the terminal or the desktop app. STOP-3 waits for approval."
  return SHIP_AUTO " Once every gate is green, STOP-3 does not wait for approval, as with --auto; a change with no undo still waits. The task is read again before its hand-over: switching it to Manual on the webapp before then stops the push, and typing --manual keeps STOP-3 for a run."
}

function live() {
  return (run_ep == "cli" || run_ep == "claude-desktop") && !run_inh
}

function why() {
  if (run_ep !~ /^[a-z0-9_-]+$/) return "this session names no entrypoint the plugin knows"
  if (run_inh) return "this session runs inside another (entrypoint " run_ep ", inherited)"
  return "this session runs as " run_ep
}

function json_text(s,   r, i, c) {
  r = ""
  for (i = 1; i <= length(s); i++) {
    c = substr(s, i, 1)
    if (c == "\\" || c == "\"") r = r "\\" c
    else if (c < " ") continue
    else r = r c
  }
  return r
}
