# Phase 6 — ship, verify, and close

Read this before phase 6, including when phase 0 sends you straight here. The knowledge audit in step 4 is mandatory and has no exception.

**Sections from this run's customisation.** Where phase 0 ran the loader, look at its output as each phase and gate in this file starts and ends, rather than trusting what you remember of the start of the run, and run its sections as its `Sections:` line says. Phase 0 found neither file ⇒ there are none. You cannot see which it was ⇒ follow `customisation.md`, beside this file, first. Here, an `after:` section for this phase runs once step 6 is done: steps 7 and 8 stay last.

## Phase 6 — Ship, verify, and close

Enter here once the user approved at STOP-3, **or** with the gates green and no wait at STOP-3 — `--auto`, or Ship mode where the plugin's message for the task's last read before its hand-over says `Auto applies to this run.` — never with `--manual` and no approval, and never when nobody who can answer reads your reply, as *No one to ask* in `SKILL.md` says. Without that wait, a run that went through phase 5 put its hand-over in the note of its move to the def for code done, which the plugin shows the user, or in chat where the project has no such def; this run did and it is in neither ⇒ write it in chat now, opening with the bold line **Hand-over**, before the step you start at.

1. **Commit and push**, one repo at a time, in **dependency order** — whatever the others build on goes first, its consumers after. If an earlier repo's pipeline is not green yet, **do not push the next one**. A chain broken in the middle is worse than nothing deployed, and without the wait at STOP-3 nobody is watching.

   **A project that ships through pull or merge requests** — as phase 3 found, which cut a branch for it — commits on that branch, pushes the branch and opens the request into the branch the project names, or else into the default branch, with the tool and in the form the project names. Pushing a branch ships nothing: **the merge into the branch the project ships from is what reaches production**, so the order above holds at the merge — the next repo's request is merged only once the branch the one before was merged into is green after its merge. Opening the requests of every repo at once is fine, since nothing ships until a merge; but checks a request ran before what it builds on was merged prove nothing about it, so run them again once that one is green, and judge the request by that run. Who merges, and how the run waits for it, is in *Pull and merge requests*, below.
2. **Watch the pipeline**, if this project has one — after a merge, the one it started on the branch it merged into. A failure that looks transient rather than caused by the change ⇒ retry it **before** digging into the logs. No pipeline ⇒ skip to step 3 and say you did — with nothing between the push and production, that live check is the only gate left.
3. **Verify it live.** Not "the pipeline is green" — find the change itself in what is now running: a marker string this change and only this change produced, an endpoint that answers differently, a row that now exists. A generic string proves nothing, because it was already there.
4. **Knowledge audit** — mandatory, never skipped:
   - `search_knowledge`, two or three queries on the identifiers you just changed; follow `links_to` / `linked_from` from any unit you created or edited.
   - Open the candidates and look for a sentence that is **now wrong, or now missing a clause**. The second kind is the one that survives review: still true, no longer complete.
   - `check_knowledge_conflict` before editing. **Fix in place — never append a correction under the old text**, or the unit ends up asserting both.
   - A knowledge unit holds contract and semantics. **Cut implementation detail**; do not mirror the code, which will move without telling you.
   - Found nothing to change? **Say that too** — "audited N units, none needed changing". Silence cannot be told apart from never having looked.
5. `log_progress` closing the task with `status: "completed"`, carrying the evidence from step 3.
6. **Record what stays true.** The task dies; the knowledge outlives it. Anything you learned that the code cannot say — a decision and why, a trade-off, a gotcha that cost you an hour — goes to `propose_knowledge`, not into a note on your own machine. One governed source is the whole point; a second copy in a local file is how the two start disagreeing.
7. **If the task was a subtask**, look up what comes next: `get_task` on the parent and read its subtasks **in the order the array returns them** — that order is the implementation order, and each subtask's `position` is auxiliary, so never re-sort by it. The next slice is the first still-open one after this — unless the parent's plan states a dependency order, which wins. Read that slice with `get_task` before you judge it: the parent's list of subtasks carries neither its body nor its log, and either can say it is blocked. Whatever you judge from a log in the rest of this step, such as whether that slice is blocked or whether a line of the parent's definition of done is met, judge from all of that log, reading any part `get_task` left out as in phase 0 step 5. If that slice is **blocked** (waiting on a decision, on another slice), say where it is blocked and **do not hand over a command** — handing someone a blocked slice is inviting them into a wall. Open and not blocked, with `--chain` typed for this run ⇒ do not hand over its command either: start it as *Chain* in `SKILL.md` says, with a `Skill` call of its own, as the last thing this run does. **No open slices left** ⇒ check the parent's own definition of done: close it if it is met, and if it is not, say exactly which line cannot be shown yet.
8. **Remind the user to compact.** You cannot run `/compact` — only they can. Hand them a line to copy, naming what to keep and what to drop: keep the closed task's ref and the evidence it closed on, the knowledge that changed, any convention discovered, and what is still unfinished; drop the contents of files read, build and test output, and the diffs. Put this **last**, after the next-slice suggestion — compacting discards what they have not read yet. A run that starts the next slice under `--chain` leaves this step out, and the run it starts comes to it in turn: say it once, where the chain ends.

## Pull and merge requests: who merges, and the wait

**A person merges, by default.** `--auto` and Ship mode drop the wait at STOP-3, not this one. The run merges only:

- when the user tells it to in this conversation — "merge it" — and then only the requests this task opened, in dependency order;
- or where the project's customisation says the run merges, and only in the case it names, such as a run with `--auto`. A case that names `--auto` covers a run Ship mode lets through too, as everything `SKILL.md` says of `--auto` does, unless the section says otherwise.

**A merge is held to what a push is held to.** Before each one, the request's own checks are green, the review of phase 4 ran, and the change has an undo: a migration, a deploy pin, anything that alters production schema or data waits for the user to tell the run to merge it, knowing that. A check still running ⇒ watch it, as step 2 watches a pipeline, and merge only once it reads green. A check that is red ⇒ do not merge; say so and wait, even on the user's word, given before they saw it. Merge the commit the review saw: pin it, where the tool takes one. A request that cannot merge as it stands — behind its target, in conflict with it — ⇒ say so and wait for a person, unless the project says how the run brings it up to date; a commit made that way is one the review never saw, so phase 4 runs again on it before any merge.

**A merge that is refused** — by a permission prompt, a classifier, a branch rule, missing rights — ⇒ the request waits for a person. Try no other way to merge it: no other tool, no API call, no push to the default branch. Whoever set that rule decided it, and nothing this plugin says stands in for the user's consent.

**The wait.** A request opened and not merged by the run ⇒ the run stops, with the task still in the def for *code done, not yet live* — in `in_progress`, where the project has no such def — and ends its turn after two things:

1. a `log_progress` that moves no status and names each request with its link and the commit it carries, in the order they are to be merged;
2. a last message that names the same requests in that order, and says what the run waits for: the user saying they merged them, or telling it to merge them.

**Coming back to it** — that answer in this conversation, or a run that phase 0 sends here — starts with each request's state, read with the tool the project names, in dependency order:

- merged ⇒ phase 6 from step 2 for its repo; merged before a request it builds on ⇒ say so plainly first: what runs now runs on the older version of what it builds on;
- still open, and the user told the run to merge it ⇒ merge it as above, then step 2;
- still open, and nobody told the run to merge it ⇒ say so, name it, and wait again: never watch a pipeline for a change that has not been merged;
- closed without being merged ⇒ say so, name it, leave the task where it is, and ask the user what comes next: never reopen it, open another, or take it for merged;
- the state cannot be read — no tool, no access ⇒ ask the user. An open request is never taken for merged.
