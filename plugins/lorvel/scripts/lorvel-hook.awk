# Reads the JSON a PostToolUse hook gets on standard input and prints what the Bash call it reports
# wrote to standard output, decoded, when that call is the plugin's loader for task-work in exactly
# the shape SKILL.md and reference/customisation.md give it. Prints nothing otherwise. lorvel-show
# is the only thing that runs it, after lorvel-json.awk, with LC_ALL=C and LORVEL_SHOW_PATHS set to
# the paths the loader may be called by, one per line.
#
# It prints nothing for input the reader gives up on. In the three strings it keeps (tool_name,
# tool_input.command, tool_response.stdout) a \b, \f or \u escape, or more than the reader's cap,
# makes that string unusable: the loader never prints a character JSON would have to write that
# way, nor that much.

END {
  if (!json_read()) exit
  if (event != "PostToolUse" || tool != "Bash" || !has_out || !has_cmd) exit
  np = split(ENVIRON["LORVEL_SHOW_PATHS"], paths, "\n")
  for (i = 1; i <= np; i++)
    if (loader_call(cmd, paths[i])) { printf "%s", out; exit }
}

# loader_call(c, path): c is, whole and alone, the loader called by that path for task-work, with
# one line naming the folder: what SKILL.md writes, and nothing before or after it.
function loader_call(c, path,   pre, rest, i) {
  if (path == "") return 0
  pre = "\"" path "\" task-work <<'LORVEL_SESSION_FOLDER'\n"
  if (substr(c, 1, length(pre)) != pre) return 0
  rest = substr(c, length(pre) + 1)
  sub(/\n$/, "", rest)
  i = index(rest, "\n")
  if (i < 2) return 0
  return substr(rest, i + 1) == "LORVEL_SESSION_FOLDER"
}

function kept(path) {
  return path == ".hook_event_name" || path == ".tool_name" || path == ".tool_input.command" || path == ".tool_response.stdout"
}

function got(path, v) {
  if (odd) return
  if (path == ".hook_event_name") event = v
  else if (path == ".tool_name") tool = v
  else if (path == ".tool_input.command") { cmd = v; has_cmd = 1 }
  else if (path == ".tool_response.stdout") { out = v; has_out = 1 }
}
