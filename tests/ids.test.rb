# encoding: utf-8
# Checks the step IDs each SKILL.md declares under metadata.lorvel.ids against the skill's own text,
# how task-work, task-create and task-split run the .lorvel/ loader, and that task-plan, which takes
# no customisation yet, does not. See plugins/lorvel/ids.md.
# Run from anywhere: ruby tests/ids.test.rb

require "yaml"
require "open3"
require "tempfile"
require "tmpdir"
Encoding.default_external = Encoding::UTF_8

PLUGIN = File.expand_path("../plugins/lorvel", __dir__)
MODES = %w[locked extend replace optional]
KINDS = %w[step gate rule]
# A skill edit never relaxes a locked ID (ids.md), so the locked set only grows.
LOCKED = {
  "task-work" => %w[STOP-1 STOP-2 STOP-3 missing-tools machine-gates no-undo chain close-on-evidence knowledge-audit no-one-to-ask no-secrets loader-only],
  "task-create" => %w[GATE-1 GATE-2 ask recheck no-one-to-ask no-secrets loader-only],
  "task-plan" => %w[GATE-1 GATE-2 GATE-3 ask plan-only no-one-to-ask no-secrets],
  "task-split" => %w[GATE-1 GATE-2 GATE-3 GATE-4 propose split-only no-one-to-ask no-secrets loader-only],
}
REPLACE = { "task-work" => [], "task-create" => %w[classify], "task-plan" => [], "task-split" => [] }
# The commands a .lorvel/ file can customise: the loader knows these three names and no other, and
# task-customize writes for them alone. task-split takes one setting and no section. task-plan
# declares its IDs like them, but nothing applies a customisation to it yet. The model may call
# every one of the four, and so may a subagent; task-plan and task-split also get to a plan or a
# split through the planning method, and PLANNERS checks what they share for that.
CUSTOMISED = %w[task-work task-create task-split]
PLANNERS = %w[task-plan task-split]
# Where a command sits in the chain is the start of its description, which the menu shows beside its
# name. task-customize is no step of the chain and carries no label.
STEP_LABEL = { "task-create" => "Step 1 — ", "task-plan" => "Step 2 (optional) — ",
               "task-split" => "Step 3 (optional) — ", "task-work" => "Step 4 — " }
# The one file that says how to get to a plan, as task-plan names it: ${CLAUDE_PLUGIN_ROOT} is
# replaced in the body of a SKILL.md, so that command can point there from another skill's folder.
# task-split names it too, for what to read before cutting work that has no map, and names the
# slicing method beside it for how to cut.
METHOD_POINTER = "${CLAUDE_PLUGIN_ROOT}/skills/task-work/reference/plan-method.md"
SLICE_POINTER = "${CLAUDE_PLUGIN_ROOT}/skills/task-work/reference/slice-method.md"
PUBLISHED = {
  "task-plan" => %w[locate GATE-1 GATE-2 GATE-3 read ask write report plan-only no-one-to-ask no-secrets],
  "task-split" => %w[locate GATE-1 GATE-2 GATE-3 read cut propose GATE-4 create report split-only no-one-to-ask no-secrets loader-only],
}
HEREDOC = "<<'LORVEL_SESSION_FOLDER'"
# The line the loader prints when there is nothing to apply; task-work and task-create quote it,
# and tell the model to say nothing about it.
NONE = File.read(File.join(PLUGIN, "scripts", "lorvel-load"))[/^none='([^']*)'$/, 1]

POINTER = {
  "task-work" => "**Sections from this run's customisation.** Where phase 0 ran the loader, look at its output as each phase and gate in this file starts and ends, rather than trusting what you remember of the start of the run, and run its sections as its `Sections:` line says. Phase 0 found neither file ⇒ there are none. You cannot see which it was ⇒ follow `customisation.md`, beside this file, first.",
  "task-create" => "**Sections from this run's customisation.** Look at the loader's output from step 1 as each step and gate in this file starts and ends, and run its sections as its `Sections:` line says. That output no longer in view ⇒ run the loader again, as `SKILL.md` says; refused ⇒ customisation is off for the rest of this run.",
}

$failures = 0
# Every ID the two customised commands declare, for the check that task-customize carries no copy
# of them.
ALL_IDS = []
def fail(msg)
  $failures += 1
  puts "FAIL #{msg}"
end

# The ID list as scripts/lorvel-ids.awk reads it: [id, kind, mode, step label, gate steps, sources].
def awk_ids(skill_md)
  dump = Tempfile.new(["dump", ".awk"])
  dump.write(<<~'AWK')
    BEGIN {
      if (!load_ids(skillmd)) { print "LOAD FAILED"; exit 1 }
      for (i = 1; i <= ids_n; i++) {
        line = ids_id[i] "\t" ids_kind[i] "\t" ids_mode[i] "\t" (ids_kind[i] == "step" ? ids_label[i] : "") "\t" ids_in[i]
        for (k = 1; k <= ids_src_n[i]; k++) line = line "\t" ids_src[i, k]
        print line
      }
    }
  AWK
  dump.close
  out, status = Open3.capture2({"LC_ALL" => "C"}, "awk", "-v", "skillmd=#{skill_md}",
                               "-f", File.join(PLUGIN, "scripts", "lorvel-ids.awk"), "-f", dump.path)
  return [:failed, out] unless status.success?
  out.force_encoding("UTF-8").lines.map do |l|
    f = l.chomp.split("\t", -1)
    f[0, 5] + [f[5..] || []]
  end
ensure
  dump&.unlink
end

(CUSTOMISED + PLANNERS).uniq.each do |skill|
  path = File.join(PLUGIN, "skills", skill, "SKILL.md")
  (fail("#{skill}: no SKILL.md"); next) unless File.exist?(path)
  text = File.read(path)
  m = text.match(/\A---\n(.*?)\n---\n/m) or (fail("#{skill}: no frontmatter"); next)
  front = YAML.safe_load(m[1])
  body = m.post_match
  fail("#{skill}: description does not start with #{STEP_LABEL[skill].inspect}") unless front["description"].to_s.start_with?(STEP_LABEL[skill])
  refs = Dir[File.join(PLUGIN, "skills", skill, "reference", "*.md")].sort.map { |f| File.read(f) }
  lorvel = (front["metadata"] || {})["lorvel"] || {}
  fail("#{skill}: schema #{lorvel["schema"].inspect}") unless lorvel["schema"] == 1
  rows = lorvel["ids"]
  (fail("#{skill}: ids is not a list"); next) unless rows.is_a?(Array) && !rows.empty?

  ids = rows.map { |r| r["id"] }
  ALL_IDS.concat(ids) if CUSTOMISED.include?(skill)
  dup = ids.select { |i| ids.count(i) > 1 }.uniq
  fail("#{skill}: duplicate IDs #{dup}") unless dup.empty?
  steps = rows.select { |r| r["kind"] == "step" }.map { |r| r["id"] }
  rows.each do |r|
    miss = %w[id kind mode what] - r.keys
    fail("#{skill}: #{r["id"]} lacks #{miss}") unless miss.empty?
    fail("#{skill}: #{r["id"]} mode #{r["mode"]}") unless MODES.include?(r["mode"])
    fail("#{skill}: #{r["id"]} kind #{r["kind"]}") unless KINDS.include?(r["kind"])
    if r["kind"] == "gate"
      ins = r["in"]
      fail("#{skill}: gate #{r["id"]} has no `in`") unless ins.is_a?(Array) && !ins.empty?
      Array(ins).each { |s| fail("#{skill}: gate #{r["id"]} in unknown step #{s}") unless steps.include?(s) }
    elsif r.key?("in")
      fail("#{skill}: #{r["id"]} is not a gate but has `in`")
    end
    if r["kind"] == "rule"
      src = r["source"]
      if !src.is_a?(Array) || src.empty?
        fail("#{skill}: rule #{r["id"]} has no `source`")
      else
        src.each do |phrase|
          fail("#{skill}: rule #{r["id"]} source not in the skill: #{phrase.inspect}") unless ([body] + refs).any? { |t| t.include?(phrase) }
        end
      end
    elsif r.key?("source")
      fail("#{skill}: #{r["id"]} is not a rule but has `source`")
    end
  end

  word = skill == "task-work" ? "Phase" : "Step"
  numbers = rows.select { |r| r["kind"] == "step" }.map { |r| r["what"][/\A#{word} (\d) —/, 1] }
  fail("#{skill}: a step does not name its #{word.downcase}") if numbers.include?(nil)
  mapped = body.scan(/^\| \*\*(\d)\*\* /).flatten
  mapped.unshift("0") if skill == "task-work" && body.include?("## Phase 0 — Locate")
  fail("#{skill}: step map #{mapped} vs step IDs #{numbers}") unless numbers == mapped
  gates = body.scan(/^\| \*\*((?:STOP|GATE)-\d)\*\*/).flatten.sort
  gate_ids = rows.select { |r| r["kind"] == "gate" }.map { |r| r["id"] }.sort
  fail("#{skill}: gate table #{gates} vs gate IDs #{gate_ids}") unless gates == gate_ids

  locked = rows.select { |r| r["mode"] == "locked" }.map { |r| r["id"] }
  fail("#{skill}: no longer locked: #{LOCKED[skill] - locked}") unless (LOCKED[skill] - locked).empty?
  replace = rows.select { |r| r["mode"] == "replace" }.map { |r| r["id"] }
  fail("#{skill}: replace #{replace} vs #{REPLACE[skill]}") unless replace.sort == REPLACE[skill].sort
  optional = rows.select { |r| r["mode"] == "optional" }.map { |r| r["id"] }
  fail("#{skill}: optional before the maintainers name it: #{optional}") unless optional.empty?

  # Claude Code runs every ```! block and every !`…` before the model reads the skill; a failing
  # one cancels the whole command. Indented ones count too.
  bang_blocks = body.scan(/^[ \t]*```!/).size
  inline_bangs = body.scan(/(?:^|\s)!`[^`]+`/).size
  # The model may call every step command, and so may a subagent, so none carries
  # disable-model-invocation, nor allowed-tools, which would put a model's call of it behind the
  # Skill tool's permission check; what tells the model when to call it has both of its sides. None
  # runs a command as it is rendered either: one that fails, or lacks a permission, cancels the
  # whole call, and with no allowed-tools nothing approves it in advance.
  fail("#{skill}: declares allowed-tools") if front.key?("allowed-tools")
  fail("#{skill}: sets disable-model-invocation") if front.key?("disable-model-invocation")
  when_to_use = front["when_to_use"].to_s
  fail("#{skill}: when_to_use lacks one of its two sides") unless when_to_use.include?("Use when") && when_to_use.include?("Do NOT use it")
  fail("#{skill}: runs a command before the model reads it") unless bang_blocks.zero? && inline_bangs.zero?
  if CUSTOMISED.include?(skill)
    # The loader runs through the Bash tool, once the model has checked the two names, and only
    # when one of them is there.
    check = "ls -d -- '${CLAUDE_PROJECT_DIR}/.lorvel/#{skill}.md' '${CLAUDE_PROJECT_DIR}/.lorvel/#{skill}.local.md'"
    fail("#{skill}: does not check the two names with ls -d") unless body.include?(check)
    loads = body.include?(%("${CLAUDE_PLUGIN_ROOT}/scripts/lorvel-load" #{skill} #{HEREDOC}))
    fail("#{skill}: does not run the loader with the folder in a quoted heredoc") unless loads
    fail("#{skill}: does not quote the loader's no-customisation line") unless NONE && body.include?("`#{NONE}`")
    fail("#{skill}: lists the whole .lorvel/ folder") if body.include?("ls -a")
    # The loader-only rule has to be in view on every run, not only in the fallback file.
    rule = skill == "task-work" ? "Never open a file in `.lorvel/` yourself" : "Never open those files any other way"
    fail("#{skill}: the loader-only rule is not in SKILL.md itself") unless body.include?(rule)
    # A refused ls -d is not "neither exists": the run cannot tell, so it goes on as with a refused
    # loader and says customisation is off, instead of running without it in silence.
    refused = body.include?("The check itself refused — a permission message, not `No such file or directory` ⇒") && body.include?("treat it as a refused loader, below.")
    fail("#{skill}: does not treat a refused check as a refused loader") unless refused
    if skill == "task-work"
      # task-work reads a reference file at each phase, and a session resumed and then compacted
      # loses what the loader printed along with SKILL.md: each phase file sends the model to the
      # fallback, which runs the loader again.
      %w[planning.md building.md shipping.md].each do |ref|
        fail("task-work: reference/#{ref} does not point to customisation.md") unless File.read(File.join(PLUGIN, "skills", skill, "reference", ref)).include?("`customisation.md`")
      end
      custom = File.join(PLUGIN, "skills", skill, "reference", "customisation.md")
      text = File.exist?(custom) ? File.read(custom) : ""
      fail("task-work: customisation.md lacks the heredoc call") unless text.include?(%("<plugin folder>/scripts/lorvel-load" task-work #{HEREDOC}))
      fail("task-work: customisation.md lacks the loader-only rule") unless text.include?("Never open a file in `.lorvel/` yourself")
      fail("task-work: customisation.md lists the whole .lorvel/ folder") if text.include?("ls -a")
      fail("task-work: a file still speaks of the <customisation> block") if ([body] + refs).any? { |t| t.include?("<customisation>") }
    end
    fail("#{skill}: body has $ARGUMENTS inside the loader command") if body =~ /lorvel-load[^\n]*\$ARGUMENTS/
    # Sections apply where they are anchored, so every step file sends the model back to them, in the
    # same words: the rules themselves are in the loader's Sections: line, stated once.
    # task-split takes no section, so it has no Sections: line to point to; what its loader can
    # print that changes the run is the one line for its setting, which the body names.
    if skill == "task-split"
      gate4 = File.read(File.join(PLUGIN, "scripts", "lorvel-load.sh"))[/"(- GATE-4 off by default) — /, 1]
      fail("task-split: the loader prints no line for defaults.approve: false") unless gate4
      fail("task-split: does not name the loader's line that turns GATE-4 off") unless gate4 && body.include?("`#{gate4}`")
    else
      fail("#{skill}: SKILL.md does not point to the Sections: line") unless body.include?("`Sections:` line")
    end
    # Three files hold no step of the flow and carry no pointer: the fallback for a lost block, the
    # planning method, and the slicing method it sends a split to, both written for any command that
    # plans and not for this one's flow.
    Dir[File.join(PLUGIN, "skills", skill, "reference", "*.md")].sort.each do |f|
      next if %w[customisation.md plan-method.md slice-method.md].include?(File.basename(f))
      fail("#{skill}: reference/#{File.basename(f)} lacks the sections pointer") unless File.read(f).include?(POINTER[skill])
    end
  else
    # Nothing applies a customisation to task-plan yet. Neither what the model's list of skills
    # shows of it nor its body runs the loader, and both scripts refuse its name. A file in .lorvel/
    # is repository text no script has checked for this command, so the body says not to open one,
    # as the other commands do.
    shown = [front["description"], front["when_to_use"], body].join("\n")
    fail("#{skill}: calls the loader") if shown.include?("lorvel-load")
    fail("#{skill}: lacks the rule against opening a file in .lorvel/") unless body.include?("Open no file in a `.lorvel/` folder")
    # That rule is the one place the folder is named: any other mention would be telling the model
    # that something in there is for this command.
    fail("#{skill}: names .lorvel/ #{shown.scan(".lorvel/").size} times, not once, in the rule against opening its files") unless shown.scan(".lorvel/").size == 1
    # Run through sh, as a missing execute bit is reported further down, not here.
    load_out, = Open3.capture2e("sh", File.join(PLUGIN, "scripts", "lorvel-load"), skill, Dir.tmpdir)
    fail("#{skill}: the loader does not refuse its name: #{load_out[0, 90].inspect}") unless load_out.include?("a command it does not know")
    show_out, = Open3.capture2e("sh", File.join(PLUGIN, "scripts", "lorvel-customize"), "show", skill, stdin_data: "#{Dir.tmpdir}\n")
    fail("#{skill}: lorvel-customize does not refuse its name: #{show_out[0, 90].inspect}") unless show_out.include?("works on task-work, task-create and task-split only")
  end
  if PLANNERS.include?(skill)
    # An ID is public from the commit that declares it: these are the ones each command has
    # published, and none of them may go. The questions about which task — and, for task-plan,
    # whether to replace the plan it already has — are asked in step 1, before the reading; so is
    # task-split's stop at a subtask, which cannot have subtasks of its own. task-split's approval
    # sits in the step that shows the split: no create_task comes before it.
    gone = PUBLISHED[skill] - ids
    fail("#{skill}: IDs gone: #{gone}") unless gone.empty?
    gate_steps = if skill == "task-plan"
                   { "GATE-2" => %w[locate], "GATE-3" => %w[locate] }
                 else
                   { "GATE-1" => %w[locate], "GATE-2" => %w[locate], "GATE-3" => %w[locate], "GATE-4" => %w[propose] }
                 end
    gate_steps.each do |gate, want|
      row = rows.find { |r| r["id"] == gate } || {}
      fail("#{skill}: #{gate} sits in #{row["in"].inspect}, not in #{want}") unless row["in"] == want
    end
    # A bare call proposes only a task this conversation created or planned; it never picks one,
    # and never looks one up on the server.
    fail("#{skill}: lacks the rule against picking or looking up a task") unless body.include?("Never pick a task yourself, and never go looking for one: no `list_tasks`, no `search_tasks`.")
    # Neither holds a method of its own: task-plan names the planning method and the section of the
    # guide that says what a plan holds; task-split names the slicing method, and the planning
    # method's reading list for work it has to cut itself.
    fail("#{skill}: does not point to the planning method") unless body.include?("`#{METHOD_POINTER}`")
    fail("#{skill}: the planning method it points to is missing") unless File.exist?(METHOD_POINTER.sub("${CLAUDE_PLUGIN_ROOT}", PLUGIN))
    if skill == "task-plan"
      fail("#{skill}: does not name the guide's section") unless body.include?('the "Writing a plan" section of `task_authoring_guide`')
    else
      fail("#{skill}: does not point to the slicing method") unless body.include?("`#{SLICE_POINTER}`")
      fail("#{skill}: the slicing method it points to is missing") unless File.exist?(SLICE_POINTER.sub("${CLAUDE_PLUGIN_ROOT}", PLUGIN))
      fail("#{skill}: does not name the planning method's reading list") unless body.include?('the "Read before you write" section of the planning method')
      # The approval has one off switch, the loader's line for defaults.approve: false; no flag, no
      # other word in the request and no other text in a file turns it off.
      fail("#{skill}: does not say that nothing else switches the approval off") unless body.include?("Nothing else switches **GATE-4** off")
      # The body stays under the ~20,000 characters Claude Code attaches again after compaction,
      # with room for the paths its variables become and the line Claude Code adds above it.
      fail("#{skill}: body is #{body.length} characters, more than 19,500") if body.length > 19_500
    end
  end
  # The loader prints labels and quoted source phrases on its Sections line, which its last filter
  # takes only in printable ASCII (and its dash).
  rows.each do |r|
    printed = r["kind"] == "rule" ? Array(r["source"]) : (r["kind"] == "step" ? [r["what"].split(" — ").first] : [])
    printed.each { |t| fail("#{skill}: #{r["id"]} prints #{t.inspect}, which is not printable ASCII") unless t.delete("—").match?(/\A[ -~]*\z/) }
  end

  # The loader reads the same list with awk (scripts/lorvel-ids.awk), in the two shapes the skill
  # writes it in; it has to see exactly what a YAML parser sees.
  want = rows.map do |r|
    label = r["kind"] == "step" ? r["what"].split(" — ").first : ""
    [r["id"], r["kind"], r["mode"], label, Array(r["in"]).join(" "), Array(r["source"])]
  end
  got = awk_ids(File.join(PLUGIN, "skills", skill, "SKILL.md"))
  fail("#{skill}: lorvel-ids.awk reads #{got.inspect}\n  YAML reads #{want.inspect}") unless got == want
  puts "#{skill}: #{rows.size} IDs, #{steps.size} steps, #{gate_ids.size} gates, #{locked.size} locked"
end

# task-customize writes the files task-work, task-create and task-split read, through scripts/lorvel-customize,
# and is customised by nothing, so it declares no IDs. It runs only when typed, and the script is the
# only command it pre-approves.
CUSTOMIZE_RULE = 'Bash("${CLAUDE_PLUGIN_ROOT}/scripts/lorvel-customize" *)'
CUSTOMIZE_CALL = %("${CLAUDE_PLUGIN_ROOT}/scripts/lorvel-customize" <verb> <command> … <<'LORVEL_INPUT'\n    ${CLAUDE_PROJECT_DIR}\n    LORVEL_INPUT\n)
cdir = File.join(PLUGIN, "skills", "task-customize")
ctext = File.exist?(File.join(cdir, "SKILL.md")) ? File.read(File.join(cdir, "SKILL.md")) : ""
if (m = ctext.match(/\A---\n(.*?)\n---\n/m))
  front = YAML.safe_load(m[1])
  body = m.post_match
  fail("task-customize: disable-model-invocation is #{front["disable-model-invocation"].inspect}") unless front["disable-model-invocation"] == true
  fail("task-customize: allowed-tools is #{front["allowed-tools"].inspect}") unless front["allowed-tools"] == CUSTOMIZE_RULE
  fail("task-customize: declares metadata") if front.key?("metadata")
  fail("task-customize: its description carries a step label") if front["description"].to_s =~ /\AStep\b/
  fail("task-customize: runs a command before the model reads it") unless body.scan(/^[ \t]*```!/).empty? && body.scan(/(?:^|\s)!`[^`]+`/).empty?
  fail("task-customize: does not give the script the folder in a quoted heredoc") unless body.include?(CUSTOMIZE_CALL)
  fail("task-customize: lacks the never-open rule") unless body.include?("Never open a file in `.lorvel/` yourself")
  fail("task-customize: body has $ARGUMENTS inside the script's command") if body =~ /lorvel-customize[^\n]*\$ARGUMENTS/

  # One source: the steps, gates, rules and modes come from `show` at run time, so no text of this
  # skill may hold a copy of them — no gate name, no ID written as code or after an operation, no
  # line of the declarations or of what `show` prints. The script's own verbs are the exception:
  # `write` is also a step of task-create.
  verbs = %w[show check write gitignore]
  shown_lines = CUSTOMISED.flat_map do |cmd|
    out, status = Open3.capture2({"LC_ALL" => "C", "LORVEL_SKILLMD" => File.join(PLUGIN, "skills", cmd, "SKILL.md"),
                                  "LORVEL_IDSMD" => File.join(PLUGIN, "ids.md")},
                                 "awk", "-v", "skill=#{cmd}", "-f", File.join(PLUGIN, "scripts", "lorvel-ids.awk"),
                                 "-f", File.join(PLUGIN, "scripts", "lorvel-points.awk"), stdin_data: "")
    fail("lorvel-points.awk failed for #{cmd}") unless status.success?
    out.force_encoding("UTF-8").lines.map { |l| l.chomp.sub(/\A- /, "") }.select { |l| l.length >= 30 }
  end.uniq
  ids = ALL_IDS.uniq
  id_re = ids.map { |i| Regexp.escape(i) }.join("|")
  ([["SKILL.md", body]] + Dir[File.join(cdir, "reference", "*.md")].sort.map { |f| [File.basename(f), File.read(f)] }).each do |name, t|
    t.scan(/`([^`\n]+)`/).flatten.each do |code|
      fail("task-customize/#{name}: names the ID #{code} as code") if ids.include?(code) && !verbs.include?(code)
    end
    t.scan(/\b(?:before|after|replace|skip):[ \t]*(#{id_re})\b/).flatten.uniq.each { |id| fail("task-customize/#{name}: anchors a section at #{id}") }
    t.scan(/\b(?:STOP|GATE)-\d+\b/).uniq.each { |g| fail("task-customize/#{name}: names #{g}") }
    fail("task-customize/#{name}: holds a line of the declarations") if t =~ /\{\s*id:|\b(?:kind|mode):[ \t]*(?:step|gate|rule|locked|extend|replace|optional)\b/
    t.scan(/^[ \t]*- (#{id_re}) \(/).flatten.uniq.each { |id| fail("task-customize/#{name}: holds the line show prints for #{id}") }
    # Nor any line `show` prints for either command — steps, rules, the modes it quotes from ids.md,
    # the settings — copied whole, or its part after a leading "- ".
    shown_lines.each do |line|
      fail("task-customize/#{name}: holds a line show prints: #{line[0, 60].inspect}") if t.include?(line)
    end
  end
  puts "task-customize: no copy of the #{ids.size} IDs or of the #{shown_lines.size} lines show prints"
else
  fail("task-customize: no SKILL.md with frontmatter")
end
# Only task-customize runs only when typed: customising a repository is the user's call to make.
Dir[File.join(PLUGIN, "skills", "*", "SKILL.md")].sort.each do |f|
  name = File.basename(File.dirname(f))
  next if name == "task-customize"
  m = File.read(f).match(/\A---\n(.*?)\n---\n/m)
  fail("#{name}: sets disable-model-invocation") if m && YAML.safe_load(m[1]).key?("disable-model-invocation")
end

# ask answers a question about the project from its knowledge, its tasks and its code, and writes
# nothing. It is no step of the chain, so its description carries no step label. The model may call
# it, so, like the four commands of the chain, it carries neither disable-model-invocation nor
# allowed-tools, and what tells the model when to call it has both of its sides. Nothing customises
# it: it declares no IDs, runs no loader, both scripts refuse its name, and its one mention of
# .lorvel/ is the rule against opening a file there. Its text names no Lorvel write tool, so nothing
# in it reads as an order to write.
ask_path = File.join(PLUGIN, "skills", "ask", "SKILL.md")
ask_m = File.exist?(ask_path) && File.read(ask_path).match(/\A---\n(.*?)\n---\n(.*)\z/m)
if ask_m
  front = YAML.safe_load(ask_m[1]) || {}
  body = ask_m[2]
  fail("ask: name is #{front["name"].inspect}") unless front["name"] == "ask"
  %w[disable-model-invocation allowed-tools metadata].each { |key| fail("ask: declares #{key}") if front.key?(key) }
  fail("ask: its description carries a step label") if front["description"].to_s =~ /\AStep\b/
  when_to_use = front["when_to_use"].to_s
  fail("ask: when_to_use lacks one of its two sides") unless when_to_use.include?("Use when") && when_to_use.include?("Do NOT use it")
  fail("ask: runs a command before the model reads it") unless body.scan(/^[ \t]*```!/).empty? && body.scan(/(?:^|\s)!`[^`]+`/).empty?
  shown = [front["description"], when_to_use, body].join("\n")
  fail("ask: calls the loader") if shown.include?("lorvel-load")
  fail("ask: lacks the rule against opening a file in .lorvel/") unless body.include?("Open no file in a `.lorvel/` folder")
  fail("ask: names .lorvel/ #{shown.scan(".lorvel/").size} times, not once, in the rule against opening its files") unless shown.scan(".lorvel/").size == 1
  %w[create_task update_task log_progress propose_knowledge update_knowledge reorder_subtasks call_api share_markdown
     revoke_share update_project propose_ku_type].each do |tool|
    fail("ask: names the write tool #{tool}") if shown.include?(tool)
  end
  load_out, = Open3.capture2e("sh", File.join(PLUGIN, "scripts", "lorvel-load"), "ask", Dir.tmpdir)
  fail("ask: the loader does not refuse its name: #{load_out[0, 90].inspect}") unless load_out.include?("a command it does not know")
  show_out, = Open3.capture2e("sh", File.join(PLUGIN, "scripts", "lorvel-customize"), "show", "ask", stdin_data: "#{Dir.tmpdir}\n")
  fail("ask: lorvel-customize does not refuse its name: #{show_out[0, 90].inspect}") unless show_out.include?("works on task-work, task-create and task-split only")
  # Every list of the commands names it, as it names task-split.
  %w[../../README.md .claude-plugin/plugin.json ../../.claude-plugin/marketplace.json].each do |rel|
    f = File.expand_path(rel, PLUGIN)
    fail("#{rel.delete_prefix("../../")}: does not name /lorvel:ask") unless File.exist?(f) && File.read(f) =~ %r{/lorvel:ask(?![\w-])}
  end
  puts "ask: model-invocable, no step label, no IDs, no loader, reads only"
else
  fail("ask: no SKILL.md with frontmatter")
end

# POSIX awk refuses a function parameter named like a function, and gawk --posix enforces it; the
# loader runs these files together.
PROGRAMS = [%w[lorvel-token.awk lorvel-ids.awk lorvel-read.awk], %w[lorvel-ids.awk lorvel-sections.awk], %w[lorvel-token.awk lorvel-check.awk],
            %w[lorvel-ids.awk lorvel-points.awk], %w[lorvel-json.awk lorvel-handover.awk], %w[lorvel-handover-scan.awk]]
PROGRAMS.each do |files|
  srcs = files.map { |f| File.read(File.join(PLUGIN, "scripts", f)) }
  funcs = srcs.flat_map { |t| t.scan(/^function\s+(\w+)\s*\(/).flatten }
  srcs.each_with_index do |t, i|
    t.scan(/^function\s+(\w+)\s*\(([^)]*)\)/).each do |name, params|
      clash = params.split(",").map(&:strip).reject(&:empty?) & funcs
      fail("#{files[i]}: #{name}() has a parameter named like a function: #{clash}") unless clash.empty?
    end
  end
end

# How to get to a plan is in one file, reference/plan-method.md of task-work. It sits beside
# planning.md so that one permission to read that folder covers both, and planning.md points to it
# as a file beside it: ${CLAUDE_PLUGIN_ROOT} is not replaced in a file the model reads with Read.
# task-plan points to the same file from the body of its SKILL.md, where that variable is replaced;
# the loop above checks that pointer.
# The method file names the section of task_authoring_guide that says what a plan holds, and it is
# no step file of task-work: it carries neither the sections pointer nor the customisation block.
# This checks the pointers, and that one heading of the list the command used to carry, "Changes
# by file", has not come back under skills/. That no file restates the guide is for a reader to
# check, not for this test.
method = File.join(PLUGIN, "skills", "task-work", "reference", "plan-method.md")
if File.exist?(method)
  mtext = File.read(method)
  fail("plan-method.md does not name the guide's section") unless mtext.include?('the "Writing a plan" section of `task_authoring_guide`')
  fail("plan-method.md speaks of the customisation of one command") if mtext.include?("<customisation>") || mtext.include?(POINTER["task-work"])
else
  fail("task-work: reference/plan-method.md is missing")
end
planning = File.read(File.join(PLUGIN, "skills", "task-work", "reference", "planning.md"))
fail("task-work: reference/planning.md does not point to plan-method.md beside it") unless planning.include?("`plan-method.md`, beside this file")
# How the slices are cut once the user chooses to split is in a second file beside it,
# slice-method.md, so the commands that plan and the one that will split cut by one rule. The
# planning method points to it as a file beside it, and it points back the same way, for the reason
# above: neither file is a SKILL.md, so ${CLAUDE_PLUGIN_ROOT} would reach the model unreplaced.
# Like the planning method, it is no step file and says nothing of the customisation of one command.
slicing = File.join(PLUGIN, "skills", "task-work", "reference", "slice-method.md")
if File.exist?(slicing)
  stext = File.read(slicing)
  fail("slice-method.md speaks of the customisation of one command") if stext.include?("<customisation>") || stext.include?(POINTER["task-work"])
  fail("slice-method.md names a path through ${CLAUDE_PLUGIN_ROOT}, which Read does not replace") if stext.include?("${CLAUDE_PLUGIN_ROOT}")
else
  fail("task-work: reference/slice-method.md is missing")
end
fail("plan-method.md does not point to slice-method.md beside it") unless File.exist?(method) && File.read(method).include?("`slice-method.md`, beside this file")
Dir[File.join(PLUGIN, "skills", "**", "*.md")].sort.each do |f|
  fail("#{f.delete_prefix(PLUGIN + "/")}: carries the old list of plan headings") if File.read(f).include?("Changes by file")
end
puts "plan method: skills/task-work/reference/plan-method.md, named by planning.md beside it; slice-method.md, named by plan-method.md beside it"
# Planning creates no subtask; task-split creates them, once the user approves the split. The three
# places that say planning creates none say who does, and every list of the commands names it.
%w[skills/task-plan/SKILL.md skills/task-work/reference/plan-method.md skills/task-work/reference/planning.md
   ids.md .claude-plugin/plugin.json ../../README.md ../../.claude-plugin/marketplace.json].each do |rel|
  f = File.expand_path(rel, PLUGIN)
  fail("#{rel.delete_prefix("../../")}: does not name /lorvel:task-split or task-split") unless File.exist?(f) && File.read(f) =~ %r{(?:/lorvel:)?task-split}
end

ids_md = File.read(File.join(PLUGIN, "ids.md"))
["- `locked` —", "- `extend` —", "- `replace` —", "- `optional` —", "`metadata.lorvel.ids`", "| `source` |"].each do |s|
  fail("ids.md lacks #{s}") unless ids_md.include?(s)
end
%w[lorvel-load lorvel-customize].each do |script|
  fail("scripts/#{script} is not executable") unless File.executable?(File.join(PLUGIN, "scripts", script))
end
fail("scripts/lorvel-load has no none= line") unless NONE
# What an install gets is the mode git records, not this checkout's.
repo = File.expand_path("..", __dir__)
if system("git", "-C", repo, "rev-parse", "--git-dir", out: File::NULL, err: File::NULL)
  %w[lorvel-load lorvel-customize].each do |script|
    mode = `git -C "#{repo}" ls-files -s plugins/lorvel/scripts/#{script}`[/\A\d+/]
    fail("git records scripts/#{script} as #{mode.inspect}, not 100755") unless mode == "100755"
  end
end
# The README states the cap on a file's sections; it has to be the one the loader applies.
seccap = File.read(File.join(PLUGIN, "scripts", "lorvel-load.sh"))[/^seccap=(\d+)$/, 1]
readme = File.read(File.join(repo, "README.md"))
fail("lorvel-load.sh has no seccap= line") unless seccap
fail("README does not give the cap on sections, #{seccap} bytes") unless seccap && readme.include?("#{seccap.to_i.to_s.reverse.scan(/\d{1,3}/).join(",").reverse} bytes")
attrs = File.exist?(File.join(repo, ".gitattributes")) ? File.read(File.join(repo, ".gitattributes")) : ""
["/plugins/lorvel/scripts/* text eol=lf", "/plugins/lorvel/**/*.md text eol=lf"].each do |line|
  fail(".gitattributes lacks #{line}") unless attrs.include?(line)
end

puts "ids tests: #{$failures.zero? ? "passed" : "#{$failures} failed"}"
exit($failures.zero? ? 0 : 1)
