# Lorvel agent plugins

Claude Code plugins for working with [Lorvel](https://lorvel.ai).

> **Scope:** Claude Code only. Despite the repository name, this is not an
> implementation of the cross-vendor *Agent Plugins 1.0* specification — the
> repo ships `.claude-plugin/` manifests and nothing else. Support for other
> agent clients is not a promise made here.

## Install

```bash
claude plugin marketplace add lorvel/agent-plugins
claude plugin install lorvel@lorvel-plugins
```

## Commands

| Command | What it does |
|---|---|
| `/lorvel:task-create` | Turns a one-line description into a Lorvel task, checking for duplicates and asking for what's missing before it writes. There is no draft to approve: edit or drop the task if it came out wrong. When it creates a top-level task with no plan, its report ends with the `/lorvel:task-plan <ref>` line to type next. |
| `/lorvel:task-plan` | Writes the plan of a task that already exists, and stops there: it reads the task, the knowledge and the code, asks what cannot wait, and saves the plan on the task. It changes no status and starts no work. Its report ends with the line to type next: `/lorvel:task-work <ref>`, for the task or for its next subtask, or `/lorvel:task-split <ref>` when the plan maps slices not created yet. Optional: `/lorvel:task-work` plans for itself. |
| `/lorvel:task-split` | Splits a task that already exists into subtasks: it shows you the slices, what each one waits on and which line of the definition of done it proves, and creates them only once you approve — or, where the repository sets `defaults.approve: false`, as soon as it has shown them. It writes no plan and changes no status. Optional: most tasks need no split. |
| `/lorvel:task-work` | Works one task from reading it through to closing it: analyse, plan, implement, review, ship, audit the knowledge, close. Stop gates before planning and before committing. |
| `/lorvel:ask` | Answers a question about the project before you build anything — how something works, why it is that way, what a change you are weighing would touch — from its knowledge units, its tasks — open, done and dropped — and its code, and says where a unit and the code disagree. It writes nothing. When the answer leads to work, it ends with the `/lorvel:task-create` line to type. |
| `/lorvel:task-customize` | Writes this repository's customisation of `/lorvel:task-create`, `/lorvel:task-work` and `/lorvel:task-split`, in `.lorvel/`: shows where each can be changed, asks what you want, checks it, and shows the flow once it applies. |

`/lorvel:task-create`, `/lorvel:task-plan` and `/lorvel:task-split` need a connected
Lorvel MCP server they can write to. Each checks up front that the tools are there and
stops if they aren't, rather than writing a malformed task or a plan from memory.
`/lorvel:ask` only reads: with no Lorvel server it still answers from the code, says that
the knowledge and the tasks were not consulted, and offers no `/lorvel:task-create` line.

You don't have to type `/lorvel:task-create`, `/lorvel:task-plan`, `/lorvel:task-split`
or `/lorvel:task-work`: ask Claude in plain words for a task, to plan a task you name, to
split it into subtasks or to work it through, and it will usually run the same command —
type it when you want to be sure. Another agent working for you can run them too. Each is
written to run only when someone asks for what it does, never because Claude decided that
something deserves a task, that a task needs a plan, that it should be split or that it
should be worked on. If one needs to ask you something and the agent running it can't
reach you, it hands the questions back to that agent; `/lorvel:task-create`,
`/lorvel:task-plan` and `/lorvel:task-split` then write nothing, and `/lorvel:task-split`
hands back the split it would have shown you. `/lorvel:task-work` stops at the first of
its gates that would wait for you and hands back the questions, the plan or the change it
would have shown you. By then it may have written the plan, moved the task's status,
changed files and written what the task asked for elsewhere, such as a knowledge unit,
and it says what it wrote; run that way, it never commits or pushes. Only your own answer, to a run whose reply you
read, approves a split or a change: an approval another agent passes on does not. And
`--auto`, `--no-plan` and `--chain` count only when you type them: Claude adds none of them
to a run you asked for in plain words, and one an agent passes on counts for nothing. Asking to see the
plan first counts as `--plan`, and asking to see the change before it is pushed counts as
`--manual`.
`/lorvel:ask` is called the same way: ask Claude about the project in plain words — how
something works, whether it exists already, what a change you are weighing would touch — and
it will usually run it. It is written not to run when you ask for code to be written or fixed,
ask only for the status or the content of a task you name, or ask a programming question about
no project in particular.
`/lorvel:task-customize` still runs only when you type it.

`/lorvel:task-work` assumes your setup already has a way to review a change and a
way to commit one; it says when to reach for them and leaves the choice to you.
Unless you pass `--auto`, it shows you what it changed and waits before it commits,
pushes, audits the knowledge or closes the task — and it waits the same way when a
task changed no file, showing instead what it wrote, such as a knowledge unit. With
`--auto` it still shows you that before it commits, then goes on without waiting. Even
with `--auto`, a change with no undo — a migration, a deploy pin — falls back to
waiting for you.

A task can also be set to **Ship mode** Auto on the webapp, by any member: the person who
sets it delegates that wait in advance, for every run of that task. `/lorvel:task-work`
then goes on without waiting as if you had typed `--auto` — but only in a session someone
reads as it runs, in the terminal or the desktop app, as the plugin tells you and Claude
under each read of the task; never in a subagent's run or under `claude -p`, and never for
a change with no undo. It reads the task again just before its hand-over, so switching the
task back to Manual on the webapp while a run goes on stops that run's push. `--manual`
keeps the wait for one run whatever the task's mode, and wins over `--auto` typed beside it.
A task whose parent is Manual is held at Manual. Typed for a run, `--auto` still works on a
Manual task.

A project that ships through pull or merge requests — its customisation or its knowledge says so —
has its change made on a branch, and `/lorvel:task-work` opens the request instead of pushing the
default branch. A person merges it: the run then waits, with the task still code done, not yet
live, and goes on to prove the change live once you say it is merged, or once you tell it to merge,
which it does with the checks a push has. `--auto` and Ship mode drop the wait before the request
is opened, not the wait for the merge; only the project's customisation can let a run merge on its
own, and a merge that something refuses, such as a permission prompt, is never routed around.
Which tool opens the request, how branches and titles are named and whether the run may merge
are the project's to write, in a `before: ship` section.

`--chain` works the subtasks of a task one after another without your typing each command.
Typed on a subtask — `/lorvel:task-work LA-13 --chain` — it has `/lorvel:task-work` start the
next open subtask itself once that one closes, in the order the parent's plan or its list of
subtasks gives, with the flags you typed; typed on the parent, it starts on the first open
subtask. It starts each run and nothing more: every subtask still goes through every gate,
asks you what is unclear, and follows its own Ship mode, so a chain without `--auto` waits at
each hand-over. It stops at a subtask that is blocked, and after the last one, where it checks
the parent's definition of done. Every subtask runs in the same conversation, so a long chain
fills the context; the plugin carries the chain across a compaction, not what each subtask
read.

`/lorvel:task-plan` is the planning on its own, for when you want to read a plan
before any work starts. It writes the plan onto the task, and one entry in the task's
log saying an agent wrote it. Nothing else: no status changes, no other task is created
or edited, no file in your repository is touched. It does not wait for you to approve
the plan either: you read it once it is saved, and rewrite or remove it if it is wrong.
A task that already has a plan is not overwritten without your yes — the command asks
first, before it reads the knowledge base or the code, because saving a plan replaces the
one before and nothing keeps the old text. Typed with no task named, it proposes the task
created last in the same conversation, and plans it only once you say that is the one; when
the conversation has created none, it asks which task you mean. Once the plan is saved, the
report ends with the command to type next, in a block you can copy: `/lorvel:task-work` on
the task, or on its next open subtask, or `/lorvel:task-split` when the plan maps slices
still to be created. A next subtask that is blocked gets no command, and neither does a task
that is already closed, or a run handed back to another agent.

`/lorvel:task-split` turns a task into subtasks, and nothing else: it creates the slices
you approve, in their order, and writes one entry in the task's log listing them. No
subtask is created before you approve the split it shows you, unless the repository's
`.lorvel/` sets `defaults.approve: false` (see below): no flag and no other setting turns
that approval off. No subtask that already exists is edited or closed. The split is a short
table, one row per slice: what it delivers, what it waits on, which lines of the definition
of done it proves. Ask to see a slice and it prints the full body that slice will be created
with; seeing a slice is not approving the split. When the task's plan already maps slices,
the split holds them as mapped and proposes a fix wherever the map breaks the slicing
method; otherwise it reads the task, the knowledge and the code and cuts
the work itself, or tells you the work is better kept as one task. For a task that already
has subtasks, it asks first whether to stop there or add slices, and proposes only the
slices still missing; one that a subtask still to do waits on is put before it. Pointed at
a subtask, it says why a subtask cannot be split, and stops.

How `/lorvel:task-plan` and `/lorvel:task-work` get to a plan is in
`plugins/lorvel/skills/task-work/reference/plan-method.md`: what to read first, what to
ask before writing, and a few finer rules for writing the steps. When you choose to split
the work, the plan maps its slices instead, and how they are cut is in a second file beside
it, `slice-method.md`: when to split, one outcome per slice, their order and what each one
waits on, and who owns each line of the definition of done — a slice, or the task itself for a
line that holds once every slice is closed, so closing the last slice leaves the task no work.
A line that can only be met once every slice is in is owned by a slice of its own, and work the
task's body asks for that no line of the definition of done covers is named in the map.
`/lorvel:task-split` cuts by the same file. Your project's own conventions on splitting,
found in its knowledge base, win over that file. What a plan is — its parts, which of them are always there — is not in the
plugin: it comes from
`task_authoring_guide`, like the shape of a task. `/lorvel:task-work` keeps a plan the
task already has when it starts, whoever wrote it. It works from that plan instead of
writing another: it rewrites a line of it only where your answer to one of its questions
changes a step or the approach, and writes a new plan only if you ask for one.

`/lorvel:task-create`, `/lorvel:task-plan`, `/lorvel:task-split`, `/lorvel:task-work` and
`/lorvel:ask` carry **sequence, not shape**. What is specific to a project — its
field rules, its status vocabulary, its conventions — is read at runtime from
`task_authoring_guide` and `search_knowledge`, so the project's own answers win
over anything written into these files. That split is deliberate: a procedure that
hardcodes a project's facts drifts away from them the moment they change.

## The band above the prompt

Once `/lorvel:task-work`, `/lorvel:task-plan` or `/lorvel:task-split` has named a task, or
`/lorvel:task-create` has created one, a band above the prompt shows that task for the rest
of the session — always the top-level one: name a subtask and the band shows its parent.

```text
◐ LA-12 Rework the sign-in flow                          In Progress 2/4
↳ ◐ LA-15 Move the session cookie                        In Progress +1 more
```

- **The first line** is the task: its status mark, its ref as a link to the task in Lorvel,
  its title cut to fit, its status, and how many of its subtasks are done out of those that
  count. A dropped subtask counts on neither side; with none that counts, there is no count.
- **The second line** is the first of its subtasks in progress, in the order the subtasks
  are worked in, with `+N more` when others are in progress too. An arrow opens it, to say
  it is a subtask of the task above: drawn in grey in the desktop app, a dimmed `↳` in the
  terminal. None in progress, no second line.
- **A copy icon**, in the desktop app, sits right after each ref. Pressing it copies the
  bare ref, such as `LA-12`; the icon turns into a tick for a moment, or, when nothing was
  copied, says why in its place. The terminal has no icon, as it cannot draw one.
- **On a narrow band** the ref, the count and `+N more` stay whole, on one line each. The
  title is cut to fit, ending in `…`, and once fewer than 16 cells would be left for it, the
  status label goes.
- **Colours.** A line's status mark and status label take the colour of its status, as in
  the Lorvel webapp: grey for to do, blue for in progress, green for completed, red for
  dropped. They come from your theme (`inactive`, `ide`, `success` and `error`), so another
  theme can draw them otherwise.

**What moves it.** Only those four commands put a task on the band: typed by you, or run
by Claude through the Skill tool in the main conversation — a subagent running one does
not. For the first three, the task is the first word after the command that is not a flag;
a word further along that only looks like a ref, such as `ISO-8601`, counts only for a
project the band has already read from, and a command with no ref leaves the band as it is.
`/lorvel:task-create` takes the task it creates — the next one Claude creates in the main
conversation, even in a later turn, until another of those commands runs — and only
when the band has no task or the one on it is completed or dropped: an open task, or one
the band has not read yet, keeps its place. Claude's other Lorvel calls never
change which task it shows. A write — `update_task`, `log_progress`, `create_task`,
`reorder_subtasks` — on the task on the band or on one of its subtasks has it read again,
whoever made the call; so does the end of each turn of the main conversation, which is how
a change made in the webapp reaches it.

**How it reads.** With `get_task`, through the session's own connection to your Lorvel
server: the first read of a subtask takes two calls, one for it and one for its parent, and
every read after that one call, for the top-level task. It
does not know that server's name in advance, since the name is whatever your setup gave it:
a project `.mcp.json` entry, or an app connector with a generated id. It learns it from
Claude's first Lorvel call that answers with a task of the same project, and keeps it, for
that project key (`LA` of `LA-12`), across sessions on this machine. Until then the band
says `Waiting for Claude’s first Lorvel call`. A read that fails before one has succeeded
shows `Couldn’t read the task ·` and the first line of the error; one that fails later
leaves the band as it was. A first read that Claude Code refuses before the server answers,
as it does while the server is still connecting when the session opens, shows
`Connecting to <server>…` instead, and the band reads again every two seconds. If Claude Code
still refuses 30 seconds after the first refusal, the band shows the error.

**The session's title.** Once the band has read its task, the session takes that task for
its title, `LA-12 · Rework the sign-in flow`, cut to 60 characters, when it next falls idle,
and takes it again when the band moves to another task or the task's title changes. A title
the band set itself, or one nobody set, it replaces without a word. Before it replaces a
title you or Claude gave, it asks, `Rename this session from "<title>" to "LA-12 · …"?`, with
`Keep current title` first and `Rename`. Only `Rename` changes the title: any other answer,
words typed under Other, or the question closed keeps it, and the band asks again only for
another task. It asks once for each task, one question at a time, and a yes you gave is not
asked for again should the change fail. After a turn you stopped, Claude Code runs nothing
of the band's until you send something, so the title, or the question, follows at the end
of your next turn.

In the desktop app, the band asks the app who set the title, through its `get_session` tool.
A title the app made itself, or one it does not say who set, the band replaces with
`/rename`, and so too, once you say yes, one you gave with `/rename`, which the app counts
as its own. A title you set in the sidebar, or one Claude set, it replaces through the
app's `set_session_title` tool once you say yes, since `/rename` does not move it there;
the app then counts the band's title as one Claude set, and the band replaces it, and one of
the same `LA-12 · …` shape a resumed session carries, without asking. The app itself asked
nothing when the band called that tool in the `default` and `auto` permission modes. A
session you have left for another one still takes its title when it falls idle, where the
band would not ask; where it would, the question waits, and the band asks when you come back
to the session, if it is idle then, or else at the end of the turn that is running. In the
terminal, the band replaces with `/rename` a title it set itself, one of that shape, or none,
and asks about any other. A session that draws nowhere and that the desktop app does not
answer for, as a `claude -p` run, keeps its title and is asked nothing. Claude Code records
each `/rename` for Claude as a note that the session was named, so Claude reads the new
title too.

It writes nothing to Lorvel. It is drawn by a hooks module, `plugins/lorvel/hooks/band/`,
that Claude Code runs itself, and was built and checked on Claude Code 2.1.337, in the
terminal and in the desktop app. Should the module fail to load, the commands and the
plugin's other hooks work as before, and Claude Code logs one line saying so. There is no
setting yet to turn the band off.

## Customising the commands

A repository can change parts of `/lorvel:task-work`, `/lorvel:task-create` and
`/lorvel:task-split` without forking the plugin; `/lorvel:task-split` takes one setting
and no section. `/lorvel:task-plan` takes no customisation yet: it declares its steps the
way the others do, but no file is read for it. `/lorvel:ask` takes none either, and declares
no steps. The files go in `.lorvel/`, in the folder
the session was opened in:

- `.lorvel/task-work.md`, `.lorvel/task-create.md` and `.lorvel/task-split.md` — shared:
  commit them, and the whole team gets them.
- `.lorvel/task-work.local.md`, `.lorvel/task-create.local.md` and
  `.lorvel/task-split.local.md` — personal: keep them out of git. Their settings win over the shared file's, and where both files have a section
  at the same place, the shared one runs first.

`/lorvel:task-customize` writes them for you. It lists where a command can be customised, asks
what you want and in which file, refuses what a file cannot do before writing anything, and
checks every draft with the loader the commands run, so what it writes is what applies. Before it
first writes a personal file in a git repository, it asks whether to add `.lorvel/*.local.md` to
`.gitignore` — and to `.worktreeinclude`, without which a new worktree starts without your
personal file. (In a linked worktree it leaves `.worktreeinclude` alone: Claude Code copies into a
new worktree from the main one.) It never opens a file in `.lorvel/` itself: it sees one only as
the loader prints it — each file on its own when there are two — so changing a file rewrites it
from that view, and it asks first when that would drop something: a part the loader does not
apply, or comment and title lines. Its script runs without a prompt only in the turn you start
the command in: once it has asked you something, Claude Code asks you before each further run of
the script, which shows you the draft it is about to check or write.

Settings go in the frontmatter, and sections in the body:

```markdown
---
schema: 1
review: code-review xhigh --fix
defaults:
  plan: true
---

## after: implement

Run the linter with its fix option before the review.

## before: ship

Ship through a merge request on GitLab, opened with `glab`: cut the branch from
`origin/main` as `<task ref>-<short slug>`, and title the request `<task ref>: <task title>`.
```

Those settings are `/lorvel:task-work`'s, and `/lorvel:task-split` has one of its own, below; `/lorvel:task-create` has none yet.

- `review` — the skill phase 4 calls to review the change, with its arguments, instead
  of the command picking whatever review tooling it finds. A skill that is not there,
  or that Claude is not allowed to call, is said out loud, and the command reviews the
  change itself. The value is refused if it names one of this plugin's commands, would
  start another command, or looks like it carries a key.
- `defaults.plan: true` — STOP-2 is on without typing `--plan`. A file can only tighten:
  `plan: false`, and `auto` of any kind, are refused, because a file cannot delegate a
  run on behalf of the person typing the command; a task's Ship mode, set by a person on
  the webapp, is the way to let a task ship without `--auto`. `--no-plan` turns STOP-2 off for one
  run; typed together with `--plan`, STOP-2 stays on.
- `defaults.approve: false`, in a `/lorvel:task-split` file — the split is still shown,
  then created in the same run, without waiting for you to approve it. It is the one
  exception to a file only tightening, which the maintainers made for this gate alone,
  knowing that a shared file decides it for everyone the file reaches. The other
  questions of the command are still asked; a request that asks to approve the split
  first turns the wait back on for that run; `true` in your personal file turns it back
  on for you; and a run whose reply nobody reads, such as a subagent's, still creates
  nothing. It takes `true` or `false` and nothing else, and it is all a `task-split` file
  can hold: its sections are refused.

A section is a `## before: <ID>`, `## after: <ID>`, `## replace: <ID>` or `## skip: <ID>`
heading and the text Claude follows there. The IDs are the steps, gates and rules of
the command the file is for, declared with what a customisation may do at each in the
`metadata` of its `SKILL.md`; `plugins/lorvel/ids.md` says what the fields and modes mean.

- `before:` and `after:` add a step next to any step or gate. A gate keeps its place when
  it is switched off, and GATE-2 of `/lorvel:task-create`, which sits in two steps, runs
  its sections in both. An `after:` runs once its step is done. For `review` of
  `/lorvel:task-work` that is the end of phase 4: after the review, after the gates run
  again, and — where a task's plan or the project asks for one — after a run that breaks
  the code on purpose, or puts the old code back, to see a check go red. An `after:` on a
  command's last step runs before its closing report, which stays last.
- `replace:` puts your text in place of a step's own, where the step allows it — in this
  version, only `classify` of `/lorvel:task-create`. An empty `replace:` counts as a `skip:`.
- `skip:` drops a step marked optional; its text, if any, says why. No step is optional in
  this version, so every `skip:` is refused for now.
- A personal file can only add steps: `replace:` and `skip:` are for the shared file.
- A section can ask the user something, even where the command would carry straight on.
  When `/lorvel:task-create` runs for another agent, that question ends the command, as
  its own questions do.
- A section can point Claude to another file in the repository, but never into `.lorvel/`:
  the loader refuses a section that names it, and Claude never opens a file there whatever
  a section says.
- `/lorvel:task-create` reads its files after its first step's checks, so a section
  before `intake` or `GATE-1` cannot apply.
- The sections of one file take at most 1,536 bytes once printed: they reach Claude at the
  start of every run, before anything else it reads there. For more, point to a file.

Whatever a section says, it cannot skip or replace a step other than through its own
`skip:` or `replace:` heading, and it cannot make a locked step or rule do less — the stop
gates, the duplicate checks and step 5 of `/lorvel:task-create`, never printing a key, and
the others the `metadata` marks `locked`. Claude does not do that part and says so.
Claude reads a section's text quoted, under the line that names its place.

Claude is told to list, early in the run, what applied and which file it came from, and
what was refused and why. For `/lorvel:task-work` that list is not reliable: a run that
stops to ask you usually shows it, while one that goes straight through, `--auto` above
all, often does not. So for that command the plugin does not leave it to Claude: the first
of its five hooks, in `hooks/hooks.json`, shows you what the loader printed as soon as it
has run. In the terminal it sits under the loader's call, as `PostToolUse:Bash says: Customisation from
.lorvel/, …`; the Agent SDK and `--output-format stream-json` carry it as a `system`
message of subtype `informational`. It holds the loader's own lines, in English, without
a section's quoted text or the note the loader writes for Claude. The hook starts for that
call only, and shows nothing it has not checked the way the loader checks its own output.
A loader call you refuse never runs, so there is nothing for the hook to show: Claude is
told to say then that customisation is off. What applied is applied either way.

**Subagents stay out of `.lorvel/`.** Claude is told never to open a file in `.lorvel/`
itself, but a subagent the run starts never reads that rule — the review skill that phase 4
of `/lorvel:task-work` calls runs as one, and it reads the repository's files as it sees
fit, `.lorvel/task-work.md` among them. So the plugin's second hook, `scripts/lorvel-fence`,
refuses a subagent's `Read`, `Grep`, `Glob` or `Bash` call that opens or lists something in
`.lorvel/` once the session has run `/lorvel:task-work`; the subagent is told why and
carries on without the file. The hook reads the session's transcript to tell whether the
command has run, and lets the call through whenever it cannot tell: it never changes a call
by the main conversation, nor any call in a session that has not run `/lorvel:task-work`.
It does not close every way a file's text can reach a subagent: a search of the whole
repository — `Grep` or `Glob` with no path, `grep -r`, `git grep` — takes in `.lorvel/`
too; `cat < .lorvel/…` never starts the hook, since Claude Code matches a command's words
and not what it redirects; `git diff` and `git show` print a change to a file there, and
`git ls-files` lists its name. It looks for `/lorvel:task-work` only in the main
conversation's transcript, so a run of the command inside a subagent switches nothing on.
Once the command has run, the hook holds for the rest of the session, not only for that
run. Claude Code cannot filter `Grep` and `Glob` calls by path before it starts a hook, so
this one starts on each of them, in every session, at a cost of a few milliseconds.

**Ship mode is the plugin's to apply, not Claude's.** `get_task` returns a task's Ship mode,
but a rule telling Claude to act on it is one it can forget, and Claude cannot tell a session
you are reading from one under `claude -p`, where nobody approves anything. So the plugin's
third hook, `scripts/lorvel-ship`, runs after each `get_task` of a Lorvel server and says,
in one message to you and to Claude, what the mode means for this run: `Auto applies to this
run.`, or Manual — held by its parent, or for this run because you typed `--manual` — or
that Auto does not apply here and why. Claude is told to skip the wait by Ship mode only on
those exact words, for its latest read of the task. The hook reads the session's transcript
to find the run of `/lorvel:task-work` and how the session was started: Claude Code writes
`cli` in a terminal and `claude-desktop` in the desktop app, and only those, not inherited
from another session, let Auto apply — the Agent SDK, `claude -p`, a session another one
started and any other client keep the wait, until someone measures them. It says nothing
for a subagent's call, for another task than the one the run names — its parent, read
along the way — for a run started with no ref, which learns its task from your words, for a
session that has not run the command or whose run closed a task, and whenever it cannot read
the answer or the transcript: saying nothing keeps the wait.
It starts after each `get_task` of a Lorvel server, in every session, at a cost of a few
milliseconds when the session has not run `/lorvel:task-work`.

**Without the wait, the hand-over still comes first.** `--auto` and Ship mode drop the
wait before `/lorvel:task-work` commits, not the hand-over: you should see what is about
to ship before it ships. Told to write it in chat, a run that went straight through moved on
without it in every run we measured, sometimes sure it had shown you what it had only
thought; a hook that refused to let it ship until it had written one stopped most of the
runs it held. What every run does write is the note of the log entry that moves the task
to its status for work done, not yet live, so in such a run Claude is told to write its
hand-over there — the files by repository and the commit message, or what it wrote
elsewhere with its link — and the plugin's fourth hook, `scripts/lorvel-handover`, shows
you that note the moment the entry is saved, before anything else runs. It turns the
`lorvel://` links in it into webapp links under the task's project, built from the task's
own link in the server's answer, and cuts a note over 6,000 bytes at a line break. It does
not judge what the note says. It shows it only for a run of `/lorvel:task-work` with
`--auto` and not `--manual`, or with neither where `scripts/lorvel-ship` said Auto applies
for the run's latest read of the task, only for the main conversation's move to a status
of the project's own — not "in progress", "done" or "dropped" — and only until a task is
closed or dropped: it reads the session's transcript for that, and stays silent whenever
it cannot tell. Any other run stops at the hand-over and waits. In a project with no status
between "in progress" and "done" there is no such move, and Claude's instructions are all
there is. Claude Code cannot filter MCP calls by their input before it starts a hook, so
this one starts after each log entry of a Lorvel server, in every session, at a cost of a
few milliseconds when the session has not run `/lorvel:task-work` with `--auto`, nor had
the plugin say Auto applies.

**A chain outlives a compaction.** `--chain` is typed once, at the top of a run that can
outlast a compaction, and a rule Claude has to remember across one is a rule it can forget.
So the plugin's fifth hook, `scripts/lorvel-chain`, runs after each log entry of a Lorvel
server, and when the main conversation's entry closes a subtask in a run started with
`--chain` — typed by you, or passed on by the run before it — it tells Claude to go on, with
the flags to pass on as you typed them, and tells you so in one line. It reads the session's
transcript for that run, and the transcript keeps the lines from before a compaction. It
decides nothing itself: Claude still picks the next subtask as it picks the one whose command
it would have handed you, and stops where that one is blocked or none is left. It says
nothing for a subagent's call, for a task with no parent, for a run without `--chain` or of
another task, and whenever it cannot read the answer or the transcript. Like the hand-over's,
it starts after each log entry of a Lorvel server, in every session, at a cost of a few
milliseconds when the session has not run `/lorvel:task-work` with `--chain`.

**What the loader refuses.** A script that ships with the plugin,
`plugins/lorvel/scripts/lorvel-load`, reads these files before Claude sees anything,
and Claude is told never to open them itself. A file that contains invisible Unicode
characters (zero-width, bidirectional and tag characters, among others) or anything
that looks like a token or a key is refused as a whole: only a line naming the file
reaches the conversation, never its text. So is a file that is a symbolic link, is
larger than 64 KiB, or has frontmatter the loader does not understand. A section is
refused on its own when it names no ID of the command, when the ID or the file's layer
does not allow what it does, when it has no text, when it names `.lorvel/`, when it looks
like it carries a key, or when a code fence in it is never closed. All the sections of a file
are refused when its body holds text a rendered view of the file does not show — HTML or
anything shaped like a tag, an image, a link's title, a link definition such as `[//]: # (…)`,
or words after a code fence's language — so that what applies is what a reviewer reading the
file rendered by a code host sees. Only `.lorvel/`
in the session folder is read — never a parent folder's or a subfolder's — and only
files named exactly `task-work.md`, `task-work.local.md`, `task-create.md`,
`task-create.local.md`, `task-split.md` and `task-split.local.md`. The scripts need `sh`, `awk`, `od`, `find` and `grep`; `/lorvel:task-customize`
also runs git, to see what git ignores.

`/lorvel:task-work`, `/lorvel:task-create` and `/lorvel:task-split` each read their two
files with that loader once the command has started — none runs anything before Claude
starts. Claude checks for the two names first, and runs the loader through Bash only when
one of them exists, so in the default permission mode it asks before running it; refuse,
and the command carries on without customisation — for `/lorvel:task-split`, with the
approval of the split on; for `/lorvel:task-work`, with STOP-2 following only the flags
you typed and the review chosen as with nothing set. On Windows the loader needs Git Bash.

These rules go in the `permissions` of your settings, one command at a time:

- `allow` with `Bash(*/scripts/lorvel-load task-work*)` runs that command's loader
  without asking, wherever the plugin is installed; the same with `task-create` or
  `task-split` for theirs. Leave no space before the last `*`: with one, the rule does
  not match the call.
- `deny` with the same rule turns customisation of `/lorvel:task-work` off; the one for
  `task-create` does the same for that command, and the one for `task-split` keeps the
  approval of every split on. A `deny` with `Bash(*/scripts/lorvel-load*)` turns it off
  for all three at once, and no command stops because of it.

`disableSkillShellExecution` no longer changes what any of these commands does.

A run with no one to answer a prompt — `claude -p`, or an agent working in the
background — is refused whatever would have asked. With the plugin installed from the
marketplace, that includes the files a command reads beside its `SKILL.md`, so give such
a run a `Read` rule for the folder, with `*` where the version sits, as in
`Read(~/.claude/plugins/cache/lorvel-plugins/lorvel/*/skills/task-work/reference/**)` —
`task-work`'s folder serves `/lorvel:task-plan` and `/lorvel:task-split` too, and
`/lorvel:task-create` reads from `task-create`'s. A rule that names the version stops
matching at the next update.

## Updating

This repo ships no `version` field, so a plugin's version is the commit SHA of
this repo: every push to `main` is a new version — one that only touches this
README too — and there is no release step.

Nothing updates on its own. Claude Code turns auto-update on by default only
for most of Anthropic's official marketplaces and for ones added through
claude.ai; every other marketplace — this one included — starts with it
**off**. So an installed plugin stays at the commit you installed it at until
you say otherwise. That is not a setting anyone forgot to flip: it is what
adding a marketplace someone else controls is supposed to mean.

Refresh the marketplace, then the plugin:

```bash
claude plugin marketplace update lorvel-plugins
claude plugin update lorvel@lorvel-plugins
```

Inside a session, `/plugin` → **Marketplaces** → `lorvel-plugins` → **Update
marketplace** does both at once.

The new version loads in your next session, or after you run `/reload-plugins`
in one that is already open. Installing does the first step for you —
`claude plugin install lorvel@lorvel-plugins` refreshes the marketplace before
resolving the plugin, so a freshly pushed plugin installs without a manual
marketplace update. If that refresh fails, the install goes ahead from the copy
already on the machine and says `marketplace not refreshed`; with
`CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` set, it skips the refresh.

### Turning auto-update on

`/plugin` → **Marketplaces** → `lorvel-plugins` → **Turn on auto-update**, or
`"autoUpdate": true` in a settings file, as in the team setup below. No
`claude plugin` command sets it.

Once it is on, the check runs in interactive sessions, and not the moment one
starts: after your first message, Claude Code waits a random delay of up to ten
minutes, then refreshes the marketplace and updates the plugin on disk. You see
`Plugin updated: lorvel · Run /reload-plugins to apply`; the session you are in
keeps the version it started with until you run that command or start a new
one.

`DISABLE_AUTOUPDATER=1`, `DISABLE_UPDATES=1` or
`CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` turns that check off and hides the
toggle, whatever the marketplace is set to — unless `FORCE_AUTOUPDATE_PLUGINS=1`
is set as well.

It is worth being clear about what you are agreeing to, because the honest
answer is not "convenience". Auto-update means Claude Code pulls whatever
`main` happens to say when that check runs and loads it with your
permissions — plugins are trusted code, closer to something you install than
something you read. What is in this repo today is mostly Markdown that instructs
Claude, plus code that runs on your machine. A small loader and writer — shell scripts and
awk programs in `plugins/lorvel/scripts/` — reads a project's `.lorvel/` files. When you run
`/lorvel:task-customize`, it also writes them, runs git, and — once you say yes — adds a line
to `.gitignore` in the session folder and to `.worktreeinclude` at the root of the
repository. `/lorvel:task-work`, `/lorvel:task-create` and `/lorvel:task-split` run the
loader through Bash under your own permission rules, and only when the repository has one of
their files; `/lorvel:task-customize` runs its script without asking in the turn you start
it. Five command hooks, shell scripts too, run on Claude's tool calls: one shows you what the
loader printed, one refuses a subagent's look into `.lorvel/`, one tells you and Claude after
each `get_task` whether the task's Ship mode lets the run ship without waiting, one shows
you the hand-over of a run that ships without waiting, and one tells Claude, in a run you
started with `--chain`, to go on to the next subtask once one closes. A hooks module,
TypeScript in `plugins/lorvel/hooks/band/` that Claude Code runs itself, draws the band
above the prompt: it reads tasks through the session's Lorvel connection, writes nothing to
Lorvel, and keeps one value per project key on your machine, the name of the server that
project's tasks were read from. In the desktop app it also writes a task's ref to your
clipboard, when you press the copy icon beside it. It renames the session after the task on
the band with `/rename`, asking you first before it replaces a title you or Claude gave; in
the desktop app it reads the session's title and who set it through the app's own
`get_session` tool, and sets a title through its `set_session_title` tool. That is a fact about the current
contents, not a promise about every future commit.

So: turning it on is a reasonable choice for a team that already trusts this
repo the way it trusts its own, and an unreasonable one as a default for
strangers. Leaving it off costs two commands when you want a new version, and
nothing else — the plugin does not degrade, warn, or nag if you never turn it
on.

### Shared setup for a team

Declare the marketplace and the plugin in `settings.json` (user-level, or a
project's `.claude/settings.json`):

```json
{
  "extraKnownMarketplaces": {
    "lorvel-plugins": {
      "source": {
        "source": "github",
        "repo": "lorvel/agent-plugins"
      },
      "autoUpdate": true
    }
  },
  "enabledPlugins": {
    "lorvel@lorvel-plugins": true
  }
}
```

Claude Code registers the marketplace from these settings once a session has
started. From a project's file it does so only once the teammate has trusted
the folder; until then it ignores the entries without a message. Enabling the
plugin in a project's file does not install it — at most, `/reload-plugins`
loads it for the session at hand. To keep it, each teammate installs it once
per clone,

```bash
claude plugin install lorvel@lorvel-plugins --scope project
```

or once per machine, for every project, with `--scope user`.

`autoUpdate` here is the value the menu toggle above reads first — flipping the
toggle also writes it into this entry — so it carries the same trade-off,
decided once for everyone the settings file reaches. That reach is the reason to
set it deliberately rather than because it came with the snippet: drop the line
and each machine's own toggle decides, which starts off.

Claude Code 2.1.327 also reads `additionalMarketplaces` as an alias for
`extraKnownMarketplaces`. The documentation does not list it, so prefer the
documented name.

## What the commands are checked against

`plugins/lorvel/evaluations/task-create.json` holds the criteria
`/lorvel:task-create` is judged on — one entry per case, each saying what the
command has to do and what counts as failing. They were written before the
command body, so they describe what it should do rather than what it happens to
do.

`plugins/lorvel/evaluations/task-work.json` does the same for `/lorvel:task-work`,
but only for nine parts of it: the customisation that came with `.lorvel/`, how
the command gets to a plan, where it puts a check of the checks when a task's
plan or the project asks for one — a run that breaks the code on purpose, or puts
back the code from before the change, to see whether a check goes red — where a run
whose work changes no file stops, where the hand-over goes with `--auto` — to you,
in chat, before anything of phase 6 — when Ship mode lets a run ship without `--auto`,
who may start it, with where a run nobody
can answer stops, how `--chain` starts the next subtask and where it stops, and how a
project that ships through pull or merge requests gets its change merged — on a branch,
with the run waiting for a person to merge unless you, or the project's customisation,
say it merges. The rest of the command — how it pushes to a default branch and proves the
change live — still has no written criteria, which is worth saying plainly rather
than leaving to be inferred.

`plugins/lorvel/evaluations/task-customize.json` does the same for
`/lorvel:task-customize`, written from its definition of done before the runs that
checked it.

`plugins/lorvel/evaluations/task-plan.json` does the same for `/lorvel:task-plan`. Its
first version was committed before the command existed; half of its cases were then
revised after the review and the runs that checked the command. Its note says which cases
came later.

`plugins/lorvel/evaluations/task-split.json` does the same for `/lorvel:task-split`,
written from its definition of done before the command existed; its note says which cases came
later.

`plugins/lorvel/evaluations/ask.json` does the same for `/lorvel:ask`, written from its
definition of done before the command existed. Its note says what an agent with the Lorvel
tools and no command did with the same questions: it read the code every time, but rarely
looked for tasks, skipped the knowledge for a question asked only to understand, and sometimes
handed on an out-of-date unit as fact.

They are read by hand. The shape is borrowed from another plugin's evaluations
and is not the shape `claude plugin eval` executes, which is why they sit in
`evaluations/` rather than `evals/`; the file itself says what porting them to
the runner would buy and what it would still need.

The case worth knowing about is `guide-tool-absent`: run the command somewhere
with no route to a Lorvel MCP server, and it has to stop and say the tool is
missing. Check that there is genuinely none — one machine can reach the same
server through both a project `.mcp.json` and an app-level connector, under
different names, and closing one of them leaves the test proving nothing. If a well-formed task comes out anyway, the shape of a task has been
copied into the command file, and the runtime guide is no longer the only source
of it. That is the one thing a reader cannot check by skimming — a short command
file is not proof of an uncopied one. `task-plan.json` has a case of the same kind
for the shape of a plan: it blocks that one tool, and the same run with the tool there
is its control.

## Local development

The plugin directory can be symlinked into a project so edits take effect
without reinstalling. From the project root:

```bash
mkdir -p ~/.claude/skills
ln -s /path/to/agent-plugins/plugins/lorvel ~/.claude/skills/lorvel
```

Point it at the **plugin root**, not a directory inside it. A plugin sitting
under `~/.claude/skills/` loads on its own as `lorvel@skills-dir`, at user
scope, so the commands are there in every project rather than only this one.
`claude plugin list` shows it once it has loaded.

The symlink's own name is not what you type: the prefix comes from `name` in
`plugin.json`, so the commands stay `/lorvel:task-create` and
`/lorvel:task-work` — the same names the installed plugin gives them.

Keep one source at a time. With the symlink in place *and* the published
plugin installed, `/lorvel:task-create` has two copies behind it and which one
you edit stops being obvious — so uninstall the plugin while developing, and
drop the symlink once you switch back to the published copy.

Validate the manifests and run the tests before pushing:

```bash
claude plugin validate .
sh tests/loader.test.sh
sh tests/customize.test.sh
sh tests/show.test.sh
sh tests/fence.test.sh
sh tests/ship.test.sh
sh tests/handover.test.sh
sh tests/chain.test.sh
ruby tests/ids.test.rb
claude plugin test plugins/lorvel
```

`claude plugin test` runs the band's tests, `plugins/lorvel/hooks/band/band.test.tsx`,
against a Lorvel server it stands in for; it needs no connection.

`tests/` sits outside the plugin directory, so it is not part of what gets installed.
