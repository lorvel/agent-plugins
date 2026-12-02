# The JSON reader the plugin's hooks share: a hook's input arrives on standard input as one JSON
# object. In awk, because the plugin's scripts need nothing but sh and awk.
#
# A hook's own awk file runs after this one and defines two functions: kept(path), true for each
# string worth building, and got(path, value), called with each one built. Its END block calls
# json_read(). A path is the keys from the top, each after a dot: ".tool_input.command". An array
# element adds "[]".
#
# json_read() reads the whole input and returns 0 on anything it does not expect: input that is not
# one JSON object, a value left open, a raw control character inside a string. In a kept string, a
# \b, \f or \u escape is left out and sets `odd`; more than `cap` bytes sets `odd` and `big`, and
# got() is then passed an empty string. It looks at most `win` bytes ahead at a time and builds no
# string it does not keep, so a large input costs time in proportion to its size.

BEGIN { s = ""; cap = 70000; win = 4096 }
{ s = s (NR > 1 ? "\n" : "") $0 }

function json_read() {
  ctl = "[" sprintf("%c", 1) "-" sprintf("%c", 31) "]"
  n = length(s); p = 1
  ws()
  if (substr(s, p, 1) != "{") return 0
  value("")
  if (bad) return 0
  ws()
  return p > n
}

function ws(c) {
  while (p <= n) {
    c = substr(s, p, 1)
    if (c != " " && c != "\t" && c != "\n" && c != "\r") return
    p++
  }
}

# A string, from its opening quote; built only when keep is set.
function str(keep,   r, rest, c, e) {
  p++
  r = ""
  odd = 0
  big = 0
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
    if (keep && length(r) > cap) { odd = 1; big = 1; keep = 0; r = "" }
  }
  bad = 1
  return ""
}

function value(path,   c, k, v, w) {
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
    w = kept(path)
    v = str(w)
    if (!bad && w) got(path, v)
    return
  }
  if (match(substr(s, p, win), /^(true|false|null|-?[0-9][0-9.eE+-]*)/)) { p += RLENGTH; return }
  bad = 1
}
