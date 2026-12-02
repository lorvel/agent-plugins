# Reads the JSON a PostToolUse hook gets on standard input and prints what the Bash call it reports
# wrote to standard output, decoded, when that call is the plugin's loader for task-work in exactly
# the shape SKILL.md and reference/customisation.md give it. Prints nothing otherwise. lorvel-show
# is the only thing that runs it, with LC_ALL=C and LORVEL_SHOW_PATHS set to the paths the loader
# may be called by, one per line.
#
# A JSON reader of its own, because the plugin's scripts need nothing but sh and awk. It reads the
# whole input, and it gives up — prints nothing — on anything it does not expect: input that is not
# one JSON object, a value left open, a raw control character inside a string. In the three
# strings it keeps (tool_name, tool_input.command, tool_response.stdout) a \b, \f or \u escape, or
# more than `cap` bytes, makes that string unusable: the loader never prints a character JSON would
# have to write that way, nor that much. It looks at most `win` bytes ahead at a time and builds no
# string it does not keep, so a large output costs time in proportion to its size.

BEGIN { s = ""; cap = 70000; win = 4096 }
{ s = s (NR > 1 ? "\n" : "") $0 }
END {
  ctl = "[" sprintf("%c", 1) "-" sprintf("%c", 31) "]"
  n = length(s); p = 1
  ws()
  if (substr(s, p, 1) != "{") exit
  value("")
  if (bad) exit
  ws()
  if (p <= n) exit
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

function ws(c) {
  while (p <= n) {
    c = substr(s, p, 1)
    if (c != " " && c != "\t" && c != "\n" && c != "\r") return
    p++
  }
}

# A string, from its opening quote; built only when keep is set. Sets odd when it held an escape
# the loader never needs, or grew past cap.
function str(keep,   r, rest, c, e) {
  p++
  r = ""
  odd = 0
  while (p <= n) {
    rest = substr(s, p, win)
    if (match(rest, "^[^\"\\\\]+")) {
      if (substr(rest, 1, RLENGTH) ~ ctl) { bad = 1; return "" }
      if (keep) r = r substr(rest, 1, RLENGTH)
      p += RLENGTH
    } else {
      c = substr(s, p, 1)
      if (c == "\"") { p++; return r }
      e = substr(s, p + 1, 1)
      if (e == "n") c = "\n"
      else if (e == "t") c = "\t"
      else if (e == "r") c = "\r"
      else if (e == "\"" || e == "\\" || e == "/") c = e
      else if (e == "b" || e == "f") { odd = 1; c = "" }
      else if (e == "u" && substr(s, p + 2, 4) ~ /^[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]$/) { odd = 1; c = ""; p += 4 }
      else { bad = 1; return "" }
      if (keep) r = r c
      p += 2
    }
    if (keep && length(r) > cap) { odd = 1; keep = 0; r = "" }
  }
  bad = 1
  return ""
}

function kept(path) {
  return path == ".hook_event_name" || path == ".tool_name" || path == ".tool_input.command" || path == ".tool_response.stdout"
}

function value(path,   c, k, v) {
  ws()
  c = substr(s, p, 1)
  if (c == "{" || c == "[") {
    p++
    ws()
    if (substr(s, p, 1) == (c == "{" ? "}" : "]")) { p++; return }
    while (!bad) {
      if (c == "{") {
        ws()
        if (substr(s, p, 1) != "\"") { bad = 1; return }
        k = str(1)
        if (bad) return
        ws()
        if (substr(s, p, 1) != ":") { bad = 1; return }
        p++
        value(path "." k)
      } else {
        value(path "[]")
      }
      if (bad) return
      ws()
      k = substr(s, p, 1)
      p++
      if (k == ",") continue
      if (k == (c == "{" ? "}" : "]")) return
      bad = 1
    }
    return
  }
  if (c == "\"") {
    v = str(kept(path))
    if (bad || odd) return
    if (path == ".hook_event_name") event = v
    else if (path == ".tool_name") tool = v
    else if (path == ".tool_input.command") { cmd = v; has_cmd = 1 }
    else if (path == ".tool_response.stdout") { out = v; has_out = 1 }
    return
  }
  if (match(substr(s, p, win), /^(true|false|null|-?[0-9][0-9.eE+-]*)/)) { p += RLENGTH; return }
  bad = 1
}
