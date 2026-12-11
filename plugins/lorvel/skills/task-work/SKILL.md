---
name: task-work
description: Step 4 — work one Lorvel task end to end, with stop gates
when_to_use: Use when the user explicitly asks for a Lorvel task that already exists to be worked on, implemented, finished or carried through to closing, in any language and whether or not they name Lorvel, or when you are a subagent handed that job on the user's behalf. Do NOT use it when the user only describes a problem, asks about a task or its status, wants a task created, planned or split, only wants a field or the status of a task changed, or means a to-do list for this session or an issue in another tracker — and never because you decided on your own that a task should be worked on.
argument-hint: <task-ref> [--plan] [--no-plan] [--auto] [--manual] [--chain]
metadata:
  lorvel:
    schema: 1
    ids:
      - {id: locate, kind: step, mode: extend, what: "Phase 0 — find the task and the phase to enter"}
      - {id: analyse, kind: step, mode: extend, what: "Phase 1 — read the task, the knowledge and the code"}
      - {id: STOP-1, kind: gate, in: [analyse], mode: locked, what: "At the end of phase 1 — ask what is still unclear; no flag turns it off"}
      - {id: plan, kind: step, mode: extend, what: "Phase 2 — write the plan, or keep the one the task already has, and move the task to `in_progress`"}
      - {id: STOP-2, kind: gate, in: [plan], mode: locked, what: "At the end of phase 2 — wait for the plan to be approved; on with `--plan` or a `.lorvel/` default, off for one run with `--no-plan`"}
      - {id: implement, kind: step, mode: extend, what: "Phase 3 — build it, log as you go, run the repo's gates"}
      - {id: review, kind: step, mode: extend, what: "Phase 4 — a review pass, every gate again, then, where the plan or the project asks for one, a run that breaks the code, or puts the old code back, to see a check go red"}
      - {id: hand-over, kind: step, mode: extend, what: "Phase 5 — summarise, move to code done, not yet live"}
      - {id: STOP-3, kind: gate, in: [hand-over], mode: locked, what: "At the end of phase 5 — wait for the hand-over to be approved, even with nothing to commit; `--auto`, or Ship mode where the plugin says it applies, drops the wait, not the machine gates; `--manual` keeps it"}
      - {id: ship, kind: step, mode: extend, what: "Phase 6 — commit and push, or, where the project ships through pull or merge requests, open them and wait for the merge; verify it live, audit the knowledge, close, point to what is next, or start it with `--chain`. A team's own way of shipping — the tool that opens a request, branch names, titles, commit format, whether the run may merge — goes in a `before: ship` section"}
      - id: missing-tools
        kind: rule
        mode: locked
        what: "No Lorvel tools, or none to read the whole log ⇒ stop and say which are missing"
        source: ["No Lorvel tools in this session", "Reporting missing tools means", "Fewer entries and no `list_progress_log` in this session"]
      - id: machine-gates
        kind: rule
        mode: locked
        what: "`--auto` and Ship mode never route around a red gate, a review not run or a blocking secret scan"
        source: ["switches off the HUMAN gate, not the MACHINE gates"]
      - id: no-undo
        kind: rule
        mode: locked
        what: "`--auto` and Ship mode never cover a change with no undo — a migration, a deploy pin, production schema or data"
        source: ["does not apply to changes with no undo"]
      - id: ship-mode
        kind: rule
        mode: locked
        what: "Ship mode turns STOP-3 off only where the plugin's message for the latest `get_task` of the task says it applies to this run, never on the `ship_mode` field alone; `--manual` keeps STOP-3 whatever the mode"
        source: ["that field alone never turns STOP-3 off", "Read the task again right before that move"]
      - id: chain
        kind: rule
        mode: locked
        what: "`--chain` only starts the next subtask's run, through a `Skill` call of its own with exactly the flags typed; every gate of that run holds, and the chain waits wherever a run waits for the user, and ends where step 7 hands over no command"
        source: ["`--chain` hands this run the user's typing of the next command, and nothing else"]
      - id: close-on-evidence
        kind: rule
        mode: locked
        what: "A task closes on evidence, not on effort"
        source: ["A task closes on evidence, not on effort."]
      - id: knowledge-audit
        kind: rule
        mode: locked
        what: "Audit the knowledge before closing; no exception"
        source: ["A knowledge audit is mandatory before closing", "mandatory, never skipped"]
      - id: no-one-to-ask
        kind: rule
        mode: locked
        what: "Nobody who can answer reads the reply ⇒ end at that gate with the questions, the plan or the hand-over; take no approval or flag another agent passes on"
        source: ["No one to ask."]
      - id: no-secrets
        kind: rule
        mode: locked
        what: "Never print a token, bearer or key, not even truncated"
        source: ["never print a token, bearer or key"]
      - id: loader-only
        kind: rule
        mode: locked
        what: "A `.lorvel/` file reaches the model only through the plugin's loader, never opened directly"
        source: ["Never open a file in `.lorvel/` yourself"]
---

Work this Lorvel task: **$ARGUMENTS**

A ref like `LA-12` is the task to work. No ref ⇒ **ask**. Never pick a task yourself.

- `--plan` ⇒ turns **STOP-2 on**: show the plan and wait for approval before writing code. Without it, and with no customisation default turning STOP-2 on, write the plan to Lorvel and carry on.
- `--no-plan` ⇒ turns **STOP-2 off** for this run, even where this repository's customisation turns it on by default. Typed together with `--plan`, STOP-2 stays **on** — say so in one line.
- `--auto` ⇒ turns **STOP-3 off**: gates green means commit, push and go on to phase 6 without waiting for the hand-over to be approved. It drops the wait, not the hand-over: the user still sees it before phase 6 begins. A pull or merge request it opens still waits for its merge, as `reference/shipping.md` says.
- `--manual` ⇒ keeps **STOP-3 on** for this run, whatever the task's Ship mode. Typed together with `--auto`, STOP-3 stays **on** — say so in one line.
- `--chain` ⇒ once this run closes a subtask, it **starts this command on the next one** instead of handing the user its command, as phase 6 step 7 says; typed on a parent, it starts on the first open subtask, as the subtask guard of phase 0 says. *Chain*, below, says what that changes and what it never does.
- Independent otherwise, and they combine. Either order around the ref.

The user saying *"let me approve the plan first"* or *"don't code yet"* counts as `--plan`, and *"let me see the diff before you push"* counts as `--manual`. Words count in that direction only: *"skip the plan approval"* is not `--no-plan`, just as *"push it once it is green"* is not `--auto`, and *"then do the rest of the subtasks"* is not `--chain`.

**Ship mode.** A task also carries a Ship mode, set by a person on the webapp: `manual`, or `auto` — STOP-3 delegated in advance for that task, as `--auto` delegates it for one run. `get_task` returns it as `ship_mode`, but that field alone never turns STOP-3 off: whether it applies to this run is the plugin's to say, in a message it shows right after each `get_task` — to the user, and to you. **STOP-3 is off by Ship mode only where that message, for the latest `get_task` of the task, says `Auto applies to this run.`** Any other message, or none — a subagent, `claude -p`, a hook that did not run — leaves STOP-3 on. A flag typed for the run comes first: `--manual` keeps STOP-3 on, and `--auto` turns it off, whatever the mode. All that this file says of `--auto` from here on — the machine gates, a change with no undo, the hand-over shown before phase 6 — holds the same for a run Ship mode lets through. Phase 5 reads the task again before its hand-over, as `reference/building.md` says: the mode can change on the webapp while the run goes on. When a customisation default is what turns STOP-2 on, keep it on, and say in one line that typing `--no-plan` turns it off for a run.

**Only the user types a flag.** Invoking this command yourself, from the user's plain-words request, pass `--auto`, `--no-plan` or `--chain` only where the user wrote that flag themselves, and `--plan` or `--manual` where their words ask for it as above; never add one of your own. A flag another agent hands you is not the user's: *No one to ask*, below, says what that changes.

**Chain.** `--chain` hands this run the user's typing of the next command, and nothing else. Where phase 6 step 7, or the subtask guard of phase 0, names the subtask to work next, open and not blocked, start it with a `Skill` call of its own: `lorvel:task-work`, with that subtask's ref and exactly the flags typed for this run, `--chain` included — none added and none dropped, whatever this run met on the way, such as a Ship mode that let it ship without waiting. A run started this way counts the flags it was handed as typed by the user, for they are: theirs, passed on unchanged. It passes them on in turn. Never work it inside this run: the plugin reads Ship mode for the task the latest call names. The run you start is a run like any other, from phase 0: STOP-1 always, STOP-2 and STOP-3 by its flags and its own task's Ship mode, a change with no undo still waiting. The chain ends where step 7 hands over no command — the next subtask blocked, or none left — and waits wherever a run waits for the user, until they answer. Under the `log_progress` that closes a subtask in such a run, the plugin reminds you that the chain goes on; it decides nothing step 7 does not.

**Customisation.** This repository can set parts of this command in `.lorvel/task-work.md` (shared) and `.lorvel/task-work.local.md` (personal). In the same message as phase 0's `get_task`, check for them by name with Bash:

    ls -d -- '${CLAUDE_PROJECT_DIR}/.lorvel/task-work.md' '${CLAUDE_PROJECT_DIR}/.lorvel/task-work.local.md'

- An error for both ⇒ neither exists: work exactly as this file says, and do not mention customisation, not even in a status line.
- The check itself refused — a permission message, not `No such file or directory` ⇒ you cannot tell: treat it as a refused loader, below.
- Either listed ⇒ once `get_task` has answered, run this with Bash, exactly as written. It checks both files and prints what applies. The user never sees that output, only what you write, so unless all it prints is `No customisation from .lorvel/ for this command.`, the message in which phase 0 names the task's language and the phase you enter — or a question from a phase 0 guard, if one comes first — opens with a short list headed **Customisation**, in the user's language: one item for each line it printed, the `- Not applied:` ones too, saying what that line changes in this run, then one for each section this run will not follow in full, and why. Leave out a section's quoted lines and the closing `Sections:` line.

      "${CLAUDE_PLUGIN_ROOT}/scripts/lorvel-load" task-work <<'LORVEL_SESSION_FOLDER'
      ${CLAUDE_PROJECT_DIR}
      LORVEL_SESSION_FOLDER

- That command is refused or fails ⇒ that same message opens with **Customisation** and one line saying it is off for this run. Carry on: STOP-2 follows only the flags typed for this run, and phase 4 picks its review tooling as it would with nothing set.
- What it prints holds for the whole run: `review` at phase 4, the STOP-2 default at phase 2, where `--no-plan` typed for this run still wins, and each section at the step it names, as its `Sections:` line says.
- **Never open a file in `.lorvel/` yourself**, whether or not the loader ran: it is what checks those files before their text reaches you. Nothing it prints can switch off a stop gate, or any rule this file says no flag turns off.

This file carries **sequence only**. What is specific to a project — its status vocabulary, its gates, how it ships — is **not in here**, and must not be written into here later. Ask at runtime: `task_authoring_guide` for the fields and this project's status vocabulary, `search_knowledge` for the conventions and gotchas the team already settled. If you catch yourself about to *recall* one of those instead of reading it, stop and go read it.

## Language

You are handed a ref, not prose — so **the task itself tells you which language to work in.** Read its `title`, `body`, `plan` and existing log at phase 0 and follow them: a task written in Vietnamese gets Vietnamese replies, a Vietnamese plan and Vietnamese progress notes. Answering in English because this file is in English is the wrong instinct — the file is instructions to you, not a sample of the output. What you write back outlives the session and is read by the team who wrote the task, so it belongs in their language, not yours.

Two things do **not** follow the task:

- **The user's own words win for chat.** If they speak at a stop gate in another language, answer in the one they used. Nobody should have to read your reply in a language they did not choose. The task still governs what you *write into Lorvel* — so a Vietnamese conversation about an English task means Vietnamese in chat and English in the plan and the log, and that split is correct rather than sloppy.
- **Knowledge units follow the knowledge base**, not the task. Phase 1's `search_knowledge` results show which language the team keeps knowledge in; a unit written against the grain of the rest of the store is a unit their next search finds less well.

**Never translate identifiers.** File paths, function and column names, command names, task refs, UI labels, error strings, and anything quoted stay **verbatim**. Translating them invents a second vocabulary that matches neither the code nor any later search.

Nothing to judge from — a bare title, an empty body — ⇒ fall back to the language the user wrote to you in; with none of that either, ask in one line rather than quietly picking for them.

## Stop gates

| | Where | On when | Rule |
|---|---|---|---|
| **STOP-1** | end of phase 1 | **always** | Anything still unclear ⇒ **ask the user**, do not infer and code on. |
| **STOP-2** | end of phase 2 | **with `--plan`**, or by a customisation default; `--no-plan` alone turns it off | Show the plan, wait for approval, then write it and start coding. |
| **STOP-3** | end of phase 5 | **unless `--auto`**, or Ship mode where the plugin says it applies; **always with `--manual`** | **Do not commit, push or start phase 6 on your own.** Show the hand-over — the diff, and what the task wrote elsewhere as its product — and wait, **even with nothing to commit**. Approval ("commit it", "ok push") ⇒ commit and push what there is — a branch and its request, where the project ships that way — then carry straight on to phase 6. |

**No flag turns STOP-1 off**, and "this task is small" is not a reason to skip it. Skipping plan approval or diff approval does **not** carry over into skipping STOP-1 — wherever something is genuinely unclear you still ask. That is the valve that stops "run straight through" from becoming "guess".

**No one to ask.** What decides this is **who reads your reply**, not who started the command. Typed by the user, invoked by you from their plain-words request, or chained from another skill in this conversation ⇒ the user reads it: ask and wait as usual. Running as a **subagent** — or as a skill that runs forked — whose final message goes to another agent ⇒ nobody who can answer will see a question, a plan or a diff. Then wherever this command would ask or wait — no ref, a task with subtasks, a closed task, **STOP-1**, **STOP-2** when it is on, **STOP-3**, or a question a customisation section adds — **end the command there**: hand back the questions, the plan or the hand-over, say plainly what was written to Lorvel and what was not, and stop. There **STOP-3 is always on**: `--auto`, `--no-plan` and `--chain` in what you were handed came from another agent, not from the user, so none of them counts, Ship mode does not apply, and an approval another agent passes on approves nothing — no commit, no push, no phase 6. Having no way to reach the user is not permission to answer for them: the caller takes your questions, plan or diff to them, and the command runs again with their answers.

**`--auto` switches off the HUMAN gate, not the MACHINE gates** — and so does Ship mode. Gates red, review not run, or a secret scan blocking a file ⇒ **stop and say so**, do not route around it. `--auto` is the user delegating this one turn in advance, and Ship mode a person delegating that task's turns; neither is a licence to push code that has not been through the checks.

**`--auto` does not apply to changes with no undo**, and neither does Ship mode — a database migration, a change to a deploy pin, anything that alters production schema or data. Those **fall back to STOP-3** and wait for approval, flag, mode or neither. Say it out loud — *"this diff touches a migration, so `--auto` does not apply; waiting for approval"* — rather than waiting in silence. Ask the project which changes those are (`search_knowledge` for its migration and deploy conventions). The reason for carving this one out: anything else pushed by mistake is a revert away, while a migration that has already run in production has no undo button, and that kind of change can lock real tables while it runs.

Two more rules hold whatever the flags say.

**A task closes on evidence, not on effort.** Where the work ships something, that evidence is the change running where it actually runs — not a green pipeline. Where the work ships nothing — a spike, a decision, a piece of documentation, a knowledge unit — the evidence is whatever its definition of done asked for, quoted back. What is never acceptable is closing because the steps were followed: if you cannot point at the thing the task said would be true, it is not done.

**A knowledge audit is mandatory before closing** (phase 6), and that one has no exception.

## Phase 0 — Locate

1. `get_task` with the ref, and in the same message the `ls -d` of **Customisation**. No Lorvel tools in this session ⇒ **stop here and say plainly which ones are missing.** Do not work the task from what you remember about it — a task worked off a remembered description is the exact failure STOP-1 exists to prevent.

   ⛔ Reporting missing tools means **reporting that they are missing** — nothing more. Do not go digging through MCP config files to diagnose it, and **never print a token, bearer or key**, not even truncated. Users can open their own files; printing it pushes their secret into a chat window they may copy elsewhere.
2. **Subtask guard**: the task has subtasks ⇒ **STOP**. List them with their status and ask which one to work. Splitting work into slices is the user's call, not yours. With `--chain` typed, do not ask: pick the subtask the way phase 6 step 7 picks the next one — the first open one, in the order the parent's plan states, or else in the order the array returns — say which one and why — opening with the **Customisation** list, as step 4 says, where the loader ran — and start it as *Chain* says; this run does none of its work. That one blocked ⇒ say where it is blocked, and stop. None open ⇒ say so, and stop: closing the parent is the last subtask's run's to do, at its phase 6, as step 7 there says.
3. **Closed guard**: already in the `completed` category ⇒ say so and ask before redoing anything.
4. **Note the task's language** from what you just read, and say which one you will be working in.
   Everything from here — replies, the plan, every log entry — follows it. Deciding this once, out
   loud, at the top is what stops a run from drifting into English three logs later. Where the
   loader ran and no guard has asked yet, this message opens with its **Customisation** list.
5. Work out which phase you are entering, and **say which one** — and, in the same message, whether STOP-3 will wait and what decides it: `--auto`, `--manual`, or the plugin's message on Ship mode after `get_task`. No such message ⇒ it waits.

   `progress_log` may hold only the newest part of the log; `progress_log_total` counts all of it. Fewer entries than the total ⇒ read the rest with `list_progress_log` before picking the phase: any sign the table below turns on — a commit, a live check, how far the work got — may sit in an older entry. Fewer entries and no `list_progress_log` in this session ⇒ **stop and say it is missing**, as step 1 does, rather than pick a phase from a log you know is partial.

Read this project's status vocabulary from `task_authoring_guide` before you read the table below. Status *categories* (`todo` / `in_progress` / `completed` / `dropped`) are the same everywhere; the *defs* over them are each project's own. A def name you remember from somewhere else is a project-fact you invented.

| Sign | Enter at |
|---|---|
| A def meaning "code done, not yet live", log has no commit | STOP-3 — ask whether it was approved |
| Same def, pushed where the project ships from, or its pull or merge request merged | Phase 6 step 2 |
| Same def, the log names a pull or merge request not merged yet | The wait for the merge, `reference/shipping.md` |
| Same def, evidence of it running live already logged | Phase 6 step 4 |
| `todo` — the task already has a plan | Phase 1; phase 2 keeps that plan |
| `in_progress` — no log, or only the entry that created the task | Phase 1 |
| `in_progress` — plan settled, nothing logged about implementing | Phase 3 |
| `in_progress` — implementation logged part-way | Phase 3, read the log for how far |
| `in_progress`, log shows a hand-over and no commit — project has no such def | STOP-3 — ask whether it was approved |
| `in_progress`, log shows a commit — project has no such def | Phase 6, at the first step the log does not already cover; a request not merged yet ⇒ the wait for the merge |

The last two rows matter for projects whose vocabulary is just the four categories: with no def for *code done, not yet live*, shipped work sits in `in_progress` looking exactly like unstarted work. The log is what tells them apart — read it before deciding you are at phase 1.

## The phases

Each phase's detail sits beside this file, and **you read the file for a phase before you work that
phase** — the steps, their order and the traps are in there. The one-line summaries below are a map,
not the instructions; working from them is the guessing this command exists to prevent. Phase 0 can
send you straight into the middle of this list, so read whichever file that phase lands in, not the
ones you skipped past.

| Phase | In one line | Read first |
|---|---|---|
| **1** Read and analyse | The task, the knowledge, the code — then what is still unclear. Ends at **STOP-1**. | `reference/planning.md` |
| **2** Plan | Write the plan the way the plugin's planning method says, or keep the one the task already has; move the task to `in_progress`. **STOP-2** when it is on. | *(same file)* |
| **3** Implement | Build it, log as you go, run this repo's own gates. | `reference/building.md` |
| **4** Review | A review pass, every gate again, then — once, never before the review — any check of the checks the plan or the project's knowledge asks for: a run that breaks the code, or puts the old code back, to see a check go red. | *(same file)* |
| **5** Hand over | Files changed by repo and what the task wrote elsewhere, move to *code done, not yet live*. Ends at **STOP-3**, even with nothing to commit. | *(same file)* |
| **6** Ship, verify, close | Push or get pull or merge requests merged, in dependency order, prove it live, audit the knowledge, close on evidence, point to what is next — or, with `--chain`, start it. | `reference/shipping.md` |

Paths are relative to `${CLAUDE_SKILL_DIR}`. If a file is missing, say so and stop — do not
reconstruct the phase from memory.

## Boundaries

Working the task means working the task. Do not deploy anything the task did not ask for, do not go fix things you noticed on the way — note them for the user instead — and do not open the next slice because this one went well: only `--chain`, typed by the user, starts it, as *Chain* says.
