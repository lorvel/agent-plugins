# Reads a session's transcript, line by line through lorvel-run.awk, up to the line of the call
# whose id is in `id` — or to its end, when that line is not written yet, as in an interactive
# terminal, where Claude Code writes the call's message only after its hooks return — and prints
# how that call's run of /lorvel:task-work ships without waiting at STOP-3, if it does:
#
#   "flag"  the latest call to /lorvel:task-work before that line carries --auto, and not --manual;
#   "mode"  it carries neither, and lorvel-ship said Auto applies to this run for the latest
#           get_task of the run's task;
#
# and, either way, the model has not closed or dropped a task through log_progress since that call:
# that ends the run, and what the session logs after it is no hand-over. Prints nothing otherwise.
# lorvel-handover is the only thing that runs it, with LC_ALL=C.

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
  if (bad || !run_open || run_args ~ / --manual /) exit
  if (run_args ~ / --auto /) print "flag"
  else if (run_ship == "auto") print "mode"
}
