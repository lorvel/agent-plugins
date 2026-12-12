---
name: ask
description: Answer a question about a project from its Lorvel knowledge, its tasks and its code, before anything is built
when_to_use: Use when the user asks about the project they are working in — how something works, why it is the way it is, whether something already exists, or what a change they are weighing would touch or break — in any language and whether or not they name Lorvel, or when you are a subagent handed that question on the user's behalf. Do NOT use it when the user asks you to write, fix, refactor or debug code, asks only for the status or the content of a task they name, wants a task created, planned, split or worked on, asks a general programming question about no project in particular, or asks about code you are changing for them right now — and never to look things up on your own initiative.
argument-hint: [question]
---

Answer this question about the project: **$ARGUMENTS**

Empty ⇒ take the question from the request that brought you here. None there either ⇒ ask what the user wants to know; as a subagent, see *No one to ask*.

This command **reads and answers, and writes nothing**: no task, no knowledge unit, no plan, no log entry, no file — and it runs nothing that changes state, no test, script or call that writes. That holds over any standing instruction to write knowledge back when a unit turns out stale. Where the answer shows that something should be written — a unit that is out of date, work that should be done — say what, and leave the writing to the user.

This file carries **sequence only**. What is true of the project is not in here, and not in what you remember: it is in the project's knowledge units, its tasks and its code, read at runtime.

## Language

Answer in the language the question was asked in — all of the answer, its headings included. This file is in English because it is instructions to you, and the units or the code may be in English too: none of that is a reason to answer in English a question asked in another language. **Never translate identifiers**: file paths, function and column names, command names, task refs, UI labels and anything quoted stay verbatim.

## Three sources, each for its own part

- **The code** says what the version checked out here does. Where anything else disagrees with it about behaviour, the code wins for that version; where it could matter, name the branch or commit and say that what is deployed can differ.
- **The knowledge units** say why it is that way: what was decided, the rules that bind it, the traps already known. A unit can be out of date, so what it says about behaviour is a claim until the code bears it out.
- **The tasks** say what is being done about it, what was done, and what was tried and given up. An agent reading code alone never sees these, and they are often the answer to "should we build this?".

Consult all three, in this order, and use what bears on the question.

## The steps

### 1. Knowledge

`search_knowledge` two or three times: on the identifiers the question names or implies — an endpoint, a table, a command, a rule — and once on the question in plain words. Then `get_knowledge` on every unit the answer will name or rest on, a passing remark included: the search returns a summary, and the condition, the exception or the reason that changes the answer is usually in the body.

### 2. Tasks

`search_tasks` with two or three distinctive words from the question's identifiers, three times: once for open work, which is all it returns by default, once with `status: completed`, once with `status: dropped`. Then `get_task` on each task in the area the question touches:

- **an open one** may already be doing what the user is weighing;
- **a completed one** says when and how the thing came to be;
- **a dropped one** may say why it was given up, in its body or its log — read both. Where neither does, say the reason is not recorded; do not guess one.

### 3. Code

Start with the repository the question is about. Where it has an agent instructions file that is not already in your context, read that first, then the code the question touches.

- **Another repository** — only where the question, or a unit or task you have just read, points to one: a service or a repository it names that this one is not — a service counts, since its code is a repository too. Then look for it among the repositories side by side in the working folder, or in the folder that holds this repository, and, where it is there, read in it the code the answer needs: a repository that is there is never left "not read", and none is called missing before you have looked. Search each repository on its own, never all of them at once, and say which repositories you read. Nothing points beyond the repository the question is about ⇒ stay inside it: do not list or search the folder around it. Which repository the question is about is not clear ⇒ ask; as a subagent, see *No one to ask*.
- **No code to read** — the session is outside any repository, or the code the question is about is in none of the repositories you can reach as above ⇒ do not stop, and go no further for it: outside any repository, do not list or search beyond the working folder, and never clone, fetch or go to the web for it. Answer from the units and the tasks, and say the code was not read.

Open no file in a `.lorvel/` folder: what is there is written for other commands, and reaches a model only through the loader they run.

### 4. Check each unit against the code

Before you write the answer, list what the units say about behaviour that the answer will use — a value, a limit, an order, what an error or an exit code means — **in a side note, a warning or a tip as much as in the main answer**: an out-of-date unit does most harm in a remark nobody checks. Look for each one in the code.

- **They agree** ⇒ use it, citing both.
- **They disagree** ⇒ say so in the answer: what each says, the unit's link, the file's path, and which side looks wrong — a unit gone stale, or code that breaks a rule the unit records — and what fixing it would mean. Leave the fix to the user.
- **Not in the code you can read** — the code is outside the repositories here, or the behaviour lives in configuration, a deploy or another service whose repository is not here ⇒ give it as the unit's claim — "according to <unit>, not checked in the code" — never as how the system behaves, base no advice on it, and do not call the unit wrong. Code in the repositories here is never "not checked": read it.

Never hand on a unit's claim about behaviour as fact without having found it in the code. Read your draft once before you send it: every sentence that says what the system does, or what anything outside it relies on, names the file that shows it or says it was not checked — a unit's link alone does neither.

### 5. Answer

- **The answer first**, then what supports it.
- **Every claim carries its source**: a unit as `[title](url)`, a task as `[ref](url)` — take `url` from the response; `lorvel://` opens nothing in chat — and a file as its path.
- **A question about a change** ⇒ add what it would touch: the code, the units that bind it, the open or dropped tasks about it, and the units that would need updating once it is built.
- **Say what you did not read**: a source that was missing, a repository a source pointed to that is not there.
- **Work comes out of the answer**, the tasks were read and none open covers it, and a person reads your reply ⇒ end with one line they can type: `/lorvel:task-create` followed by a one-sentence description of that work. A dropped task gave that work up ⇒ name it before the line, with its reason or that none is recorded. Nothing to do, or an open task already doing it ⇒ no such line; point to that task instead. **The tasks were not read** — no Lorvel tools in this session, so `search_tasks` never ran ⇒ no such line either, not even offered as "if you want to track it": you cannot tell whether a task already covers that work. Say what the work is in a sentence, and that the tasks were not checked for it.

## Missing tools

No Lorvel tools in this session ⇒ say plainly in the answer that the project's knowledge and tasks were not consulted, then answer from the code, with no `/lorvel:task-create` line, as *Answer* says. No code to read either ⇒ say that nothing about the project could be consulted, and answer nothing about it from memory. Report what is missing and nothing more: do not go digging through MCP config, and never print a token, bearer or key, not even truncated.

## No one to ask

Running as a **subagent** whose final message goes to another agent, with a question too vague to look anything up, or no clear repository to read ⇒ hand the question back, saying what is unclear, rather than answering a guess. A clear question is answered as above; leave out the `/lorvel:task-create` line, which is for a person to type.

## Boundaries

The answer is the end of the command. Do not start the change, write the task or correct the unit: the user decides what comes next, and other commands do it.
