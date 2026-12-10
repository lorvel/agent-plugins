# Reads a session's transcript, line by line through lorvel-run.awk, up to the line of the call
# whose id is in `id` — or to its end, when that line is not written yet, as in an interactive
# terminal — and prints the flags typed for the run of /lorvel:task-work that call belongs to, in
# the order they were typed, each once, when that run carries --chain and is the run of the task
# the call closed: `ref` and `tid` hold that task's ref and id. Prints nothing otherwise.
# lorvel-chain is the only thing that runs it, with LC_ALL=C.
#
# The run is the latest call to /lorvel:task-work before that line — typed by the user, or the
# Skill call a run with --chain makes for the next subtask, which carries the same flags — with no
# task closed or dropped since: lorvel-run.awk ends a run there. Only the five flags SKILL.md
# defines are printed; any other word of the arguments is not passed on.

BEGIN {
  if (id !~ /^[A-Za-z0-9_-]+$/) { bad = 1; exit }
  THIS = "\"id\":\"" id "\""
}

index($0, "\"isSidechain\":true") { next }

{
  here = index($0, THIS)
  run_line(here ? substr($0, 1, here - 1) : $0)
  if (here) exit
}

END {
  if (bad || !run_open || run_args !~ / --chain /) exit
  if (!(run_ref != "" ? ref == run_ref : run_uuid != "" && tid == run_uuid)) exit
  n = split(run_args, w, " ")
  out = ""
  for (i = 1; i <= n; i++) {
    f = w[i]
    if (f != "--plan" && f != "--no-plan" && f != "--auto" && f != "--manual" && f != "--chain") continue
    if (index(" " out " ", " " f " ")) continue
    out = out (out == "" ? "" : " ") f
  }
  print out
}
