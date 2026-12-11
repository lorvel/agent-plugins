---
name: task-plan
description: Step 2 (optional) — plan a Lorvel task without starting it
when_to_use: Use when the user explicitly asks for a plan to be written for a Lorvel task that already exists, in any language and whether or not they name Lorvel, or when you are a subagent handed that job on the user's behalf. Do NOT use it when the user wants a task worked on, implemented or closed, wants a task created, asks about a task or about the plan it has, asks for Claude Code's plan mode, or wants a plan that belongs to no task in Lorvel — and never because you decided on your own that a task needs a plan.
argument-hint: [task-ref]
metadata:
  lorvel:
    schema: 1
    ids:
      - {id: locate, kind: step, mode: extend, what: "Step 1 — find the task, get the guide and the planning method, check the tools"}
      - {id: GATE-1, kind: gate, in: [locate], mode: locked, what: "No guide, or no section on plans in it ⇒ stop; a missing write tool ⇒ stop too"}
      - {id: GATE-2, kind: gate, in: [locate], mode: locked, what: "The task already has a plan ⇒ ask whether to replace it, write nothing until yes"}
      - {id: GATE-3, kind: gate, in: [locate], mode: locked, what: "No ref, and the request names no task ⇒ the task this conversation created last is only a proposal; ask, and write nothing until the user says it is the one"}
      - {id: read, kind: step, mode: extend, what: "Step 2 — read what the planning method lists; change nothing"}
      - {id: ask, kind: step, mode: locked, what: "Step 3 — ask what cannot wait for the plan"}
      - {id: write, kind: step, mode: extend, what: "Step 4 — write the plan and save it"}
      - {id: report, kind: step, mode: extend, what: "Step 5 — once the plan is saved: one log entry, the link, the next command for a person to type, stop"}
      - id: plan-only
        kind: rule
        mode: locked
        what: "Writes the plan of one task and one log entry on it: no status, no other task, no file, no start on the work"
        source: ["The `plan` of that one task, and one log entry on it.", "No status moves", "No other task is created or edited", "No file of the repository is changed", "No start on the work"]
      - id: no-one-to-ask
        kind: rule
        mode: locked
        what: "Nobody who can answer reads the reply ⇒ end with the questions"
        source: ["No one to ask."]
      - id: no-secrets
        kind: rule
        mode: locked
        what: "Never print a token, bearer or key, not even truncated"
        source: ["never print a token, bearer or key"]
---

Plan this Lorvel task, without starting it: **$ARGUMENTS**

A ref like `LA-12` is the task to plan. Whatever else the user wrote with it says what they want of the plan, or answers a question this command would ask. No ref there ⇒ take the task from the request that brought you here. That names none either ⇒ **GATE-3**: a task this conversation created is only a proposal. It has created none ⇒ **ask** for the ref. Never pick a task yourself, and never go looking for one: no `list_tasks`, no `search_tasks`.

This file carries **sequence only**. **How to get to a plan is not in here**: it is in the plugin's planning method, `${CLAUDE_PLUGIN_ROOT}/skills/task-work/reference/plan-method.md`. **What a plan holds is in neither file**: it is the "Writing a plan" section of `task_authoring_guide`, read at runtime. Do not write a plan out of what you remember about Lorvel.

## Language

You are handed a ref, not prose — so **the task itself tells you which language to work in**: a task written in Vietnamese gets Vietnamese replies, a Vietnamese plan and a Vietnamese log entry. This file being in English is no reason to answer in English. **The user's own words win for chat**: if they write to you in another language, answer in that one; the plan and the log entry still follow the task.

No task to read yet — a bare call that has to ask for the ref — ⇒ ask in the language of the conversation so far, not in this file's.

**Never translate identifiers** — file paths, function and column names, command names, task refs, UI labels and anything quoted stay verbatim.

## What this command writes

**The `plan` of that one task, and one log entry on it.** Nothing else:

- **No status moves** — not this task's, not its parent's.
- **No other task is created or edited.** No subtask either, even when the plan maps slices: `/lorvel:task-split` creates them, once the user approves the split.
- **No file of the repository is changed.**
- **No start on the work**: no code, no branch, no commit. Finishing step 5 is the end of the command. Where step 5 ends its report with the next command, that line is how the user starts the next step: handing it over is not starting it.

And **no approval round**: the user reads the plan once it is saved, and can rewrite or remove it.

## Stop gates

| | Where | Rule |
|---|---|---|
| **GATE-1** guide and tools | step 1 | `task_authoring_guide` missing, or its answer has no "Writing a plan" section ⇒ **stop and say so plainly**. `update_task` or `log_progress` missing ⇒ **stop and say so now**, not at step 4. Report what is missing and nothing more: do not go digging through MCP config, and never print a token, bearer or key, not even truncated. |
| **GATE-2** a plan already there | step 1 | The task already has a plan ⇒ **ask whether to replace it** once step 1's reads are in, before the reading of step 2, and **write nothing until the user says yes**. Say what a yes costs: saving a plan replaces the whole of the one before, and nothing keeps the old text. No ⇒ the command ends, and the plan stays as it is. The request that started this run already says to replace it ⇒ that is the yes. |
| **GATE-3** a task this conversation created | step 1 | No ref, and the request names no task ⇒ the task returned by the latest `create_task` that succeeded in this conversation — whichever command made the call, a subtask included — is a proposal, not the task to plan. Read it as step 1 reads a task named by its ref, then **ask whether it is the one to plan**, naming its ref and its title — in the same round as the question about a closed task and **GATE-2**'s, when they apply — and **write nothing until the user says yes**. No ⇒ propose no other task: ask for the ref, and run step 1 again with it. Handed back to a caller, the question carries the ref, so the run that follows a yes is given that ref. |

None of the three has an off switch.

**No one to ask.** What decides this is **who reads your reply**, not who started the command. Typed by the user, invoked by you from their plain-words request, or chained from another skill in this conversation ⇒ the user reads it: ask as usual. Running as a **subagent** — or as a skill that runs forked — whose final message goes to another agent ⇒ nobody who can answer will see a question. Then wherever this command would ask — no ref, the task **GATE-3** proposes, a closed task, **GATE-2**, step 3 — **end the command there**: hand back the questions, say plainly that nothing was written, and stop. Having no way to reach the user is not permission to answer for them: the caller takes the questions to them and runs the command again with the answers. Nothing to ask ⇒ straight through to step 5, whose report then leaves out the next command: that line is for a person to type.

## The steps

| Step | In one line |
|---|---|
| **1** Locate | The task, the guide, the planning method. **GATE-1**, then **GATE-2** and **GATE-3**. |
| **2** Read | What the planning method lists. Read only. |
| **3** Ask | What cannot wait for the plan. |
| **4** Write | The plan; then save it. |
| **5** Report | Once saved: one log entry, the link, and — for a person reading — the command to type next; stop. |

### 1. Locate

Three reads, all before any question about the task, in one message where you can: `get_task` on the task — the one named, or the one **GATE-3** proposes; `task_authoring_guide` — keep its `token`, and read its "Writing a plan" section whole; and the planning method, with the Read tool.

- **No Lorvel tools in this session, or the planning method cannot be read** ⇒ stop, and report it as **GATE-1** reports a missing tool.
- **The task is closed** — its status is in the `completed` or the `dropped` category ⇒ say so and ask whether to plan it anyway, before the reading of step 2 and in the same round as the questions of **GATE-2** and **GATE-3** that apply. No ⇒ the command ends, with nothing written.
- **The task has subtasks** ⇒ the work is already split, which answers what the planning method asks about splitting. Plan the task you were given, as the method says for work that is split: those subtasks are its slices. Read each with `get_task`; write to none, their order included.

### 2. Read

Read everything the planning method lists. Where `get_task` returned only the newest part of the log, the method means the whole of it.

**Change nothing while you read**: no file edited, no command that writes. **Open no file in a `.lorvel/` folder**: what is there is written for other commands, and reaches a model only through the loader they run.

Part of that list cannot be read here — no codebase, no `search_knowledge` ⇒ carry on without it, and say which in the log entry and the report.

### 3. Ask

Ask what the planning method says cannot wait for the plan, the way it says to ask. This command asks no more than that.

**Nothing to ask ⇒ go straight to step 4. Do not ask permission to write.**

### 4. Write

Write the plan the way the planning method says. What a plan holds is in the guide's section, not in this file.

Save it with `update_task` alone in its message, passing the `token` from step 1 and `plan` — no other field.

- **Refused for an expired token** ⇒ ordinary, not a fault: call `task_authoring_guide` again for a fresh one and retry once.
- **Refused for anything else** — a credential that can only read, a permission nobody gave ⇒ say plainly that the plan is not saved, show it in chat so the work is not lost, and write no log entry.

### 5. Report

Only once the plan is saved:

1. **One** `log_progress` on the task, with no status. It opens with this line, **in the language of the task**:

   > *This plan was written by an agent via `/lorvel:task-plan`. Nobody read it before it was saved.*

   Translate the sentence; keep `/lorvel:task-plan` **verbatim** — that name is how anyone finds which plans an agent wrote. The rest says briefly what the user answered on the way, whether a plan the task had was replaced, what of the reading was skipped, and — where the plan maps slices — that it does and is not to be built from.

   This call fails ⇒ check the task's log before one more try: the entry may be there. Still missing ⇒ tell the user the plan is saved but has no log entry.
2. Report to the user as `[<ref>](<url>)`, taking `url` from the response. Say in a line or two what is still undecided and what of the reading was skipped, and that the plan is theirs to rewrite or remove.
3. **End the report with the next command**, alone in a fenced code block — only when the user reads your reply. Nobody who can answer reads it, as *No one to ask* says ⇒ leave the line out: it is for a person to type, and handed to an agent it reads as an invitation to start the next step now.

   Which command follows from what this run knows, not from how the plan reads:

   | This run | The line |
   |---|---|
   | The task has no subtasks, and the user did not choose to split it — a top-level task, or a subtask planned on its own | `/lorvel:task-work <ref>` |
   | A top-level task with no subtasks, and the user chose to split it | `/lorvel:task-split <ref>` |
   | The task has subtasks, and the plan maps a slice that none of them delivers | `/lorvel:task-split <ref>` |
   | The task has subtasks, and the plan maps no slice beyond them | `/lorvel:task-work <ref of the next subtask>` |

   The choice to split counts wherever the user made it: at step 3, or in the request that started this run. A subtask the user chose to split gets no line: `/lorvel:task-split` does not split a subtask, so say that instead.

   `<ref>` is the ref of the task you planned. The next subtask is the first open one in the dependency order the plan states, or else in the order `get_task` returned them. Judge whether it is blocked from what step 1 read of it — its body and all of its log, reading with `list_progress_log` any part `get_task` left out — never from the parent's list of subtasks, which carries neither. It is blocked — it waits on a decision, or on another slice — ⇒ no line: say which subtask comes next and what it waits on, and offer no later one in its place. No subtask still open ⇒ no line.

   No line either for a task that is closed, planned because the user said to plan it anyway: work on a closed task is not the next step of anything. A run that ends before the plan is saved never reaches this step, so it hands over no line.

   The block is what gives the user a copy button: plain text and an inline code span have none. Write it like this, with the real command and the real ref:

   ```
   /lorvel:task-work <ref>
   ```

   Three backticks and **no language tag** — never `bash`, `sh`, `shell`, `zsh` or `console`: the desktop app puts a Run button on a one-line shell block, and this is a slash command for the prompt box, not a shell command. Nothing else in the block — no `$`, no comment, no flag, no second command: a flag is the user's to type. The block is the last thing the report says.

   Handing over the line is not running it. Do not call `lorvel:task-work` or `lorvel:task-split`, and do not start the work: the command ends here.
