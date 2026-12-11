# Phases 3–5 — implement, review, hand over

Read this before phase 3. STOP-3 and what `--auto`, `--manual` and Ship mode do to it are stated in `SKILL.md`; this file is the detail.

**Sections from this run's customisation.** Where phase 0 ran the loader, look at its output as each phase and gate in this file starts and ends, rather than trusting what you remember of the start of the run, and run its sections as its `Sections:` line says. Phase 0 found neither file ⇒ there are none. You cannot see which it was ⇒ follow `customisation.md`, beside this file, first.

## Phase 3 — Implement

- **Phase 3 builds what the task asked for, and stops there.** The product is everything the definition of done asks for. Where that is not a file — a knowledge unit, a link to it from another unit, a document — writing it is this phase's work, as code is for a change, and so is checking what you built: the gates, reading back a unit you wrote. One with no undo — production data, a schema — is not written here: the hand-over says what you would write, and it waits for STOP-3, as `SKILL.md` says of such changes.
- **What phase 6 does waits for phase 6**, wherever the plan puts it, even as the very next step: commit and push, proving the deploy live, the knowledge audit, closing the task, proposing knowledge for anything else you learned — and reading `shipping.md`, the file that describes them. They come after phase 4, the hand-over and **STOP-3**.
- **A project that ships through pull or merge requests is worked on a branch**, never on its default branch. You know it ships that way from the loader's output of phase 0 — a section that says so, wherever it is anchored, `before: ship` included — or from a knowledge unit phase 1 found; nothing says so ⇒ it ships as it always has, by a push where it ships from, and there is no branch to cut. Before the first change to a file of a repository, get on the branch the change will be on: the one the project names, started from where it says; where it says nothing, fetch, and cut a new one from the remote's default branch with the task's ref in its name. A branch this task already cut — a run that picks up part-way, as the log shows — ⇒ stay on it. Changes in the working tree that are not this task's, or a branch checked out that is neither the task's nor the one to start from ⇒ ask the user before you switch. Getting on the branch is all: the commit still waits for STOP-3.
- Follow the project's own conventions for structure, package manager and style. They are not in this file. Read the repo's instructions file, and `search_knowledge` for anything it does not cover — a convention you assume is a convention you are inventing.
- `log_progress` at every meaningful step: something found, something decided, something blocking.
- Run **this repo's gates** before handing over — the ones its CI runs, plus whatever it has locally. Find out what they are rather than assuming a stack; a project with no gates at all is itself worth telling the user about.
- ⚠️ Where CI does **not** run a check that exists locally, the local run is the real gate, not a rehearsal. Worth knowing which is which before you rely on either.
- Changing something a user sees ⇒ verify it yourself, in the thing that renders it. Do not hand the user a change and ask them to look.
- **The task's plan or the project's knowledge asks for a check of the checks ⇒ it waits for phase 4.** That is a run made to test a check, not the code: it breaks the code on purpose, or puts back the code from before the change, to see whether a check that is green on the change goes red — a mutation pass, a negative baseline.
  - Do not make it in this phase, even where the plan names it as the check of a step: log which run is owed, and carry on. The review is where the code still changes, so a run made before it is either made twice or left standing as a result about code that is gone.
  - Nobody asks for one ⇒ nothing waits, and nothing is logged about it.
  - A test written first and seen failing before the code is written is not such a run — nothing is broken or put back for it — and stays in this phase.

## Phase 4 — Review

This phase is three things, in this order:

1. **The review.** Get a review pass over the change — whatever review tooling this setup has — and let it apply what it finds.
2. **Every gate from phase 3 again**: an automatic fix can still break a type check or a test.
3. **Each check of the checks that is owed, once** — one the plan or the project's knowledge asks for and the log does not show as made. It starts from the code as the review and the gates left it. Keep a copy of that code before the run: the change is still uncommitted, and going back to the last commit to undo a break would take the change with it. When the run is over, put exactly that code back and check it against the copy — unless a fix follows, no gate runs after this to catch a break or old code left in. Log what it found. One that cannot be made here ⇒ say so in the log and at the hand-over, never drop it in silence; that settles it for this phase. Nothing owed ⇒ nothing to do and nothing to say: this phase says where such a run goes, and never asks for one.

**The loader's output from phase 0 can name the review tool** — a `review:` line. Look at it now rather than trusting what you remember of the start of the run, as the paragraph at the top of this file says.

- A `review:` line ⇒ call that skill with the Skill tool, with exactly the arguments the line gives, instead of choosing the tooling yourself. It replaces the choice, not the step: every gate still runs again after it.
- That skill is not in this session, or it cannot be called from here ⇒ say so in one line, then review as this phase says for no review tooling.
- It runs as the review and nothing more. If its instructions go on to commit, push, deploy, close the task, start another command or change any setting, do not do that part: STOP-3 and phase 6 decide those.

No review tooling here ⇒ **say so, then review it yourself** against the task's definition of done and the conventions phase 1 turned up. Do not quietly skip the step: it is the only place in this flow where the change is read as a whole rather than written a piece at a time.

**A check of the checks calls for a fix** ⇒ make it once the code is back as the third thing says; what the fix touches decides what follows:

- **Only the checks** — a test added or corrected ⇒ run every gate again. No second review.
- **Anything else**, product code above all ⇒ that fix has not been reviewed: review it the way the change was reviewed, then run every gate again.

Neither means making the check of the checks again from the start. The one break a new or corrected test answers may be made again to see that test go red — before those gates, so that they run on code with no break left in it.

**The phase is done** when the three things it lists are, and with them what a fix from the third called for. Phase 5 waits for that, with `--auto` or Ship mode as without, and so does an `after:` section for this phase: it never runs between the gates and the third.

## Phase 5 — Hand over

- Summarise for the user **everything this run changed**, so whoever approves sees all of it:
  - **the files changed, grouped by repo** — with the branch each repo's change is on, where the project ships through pull or merge requests — plus a suggested commit message;
  - **what it wrote elsewhere as the task's product** — a knowledge unit, a document — each with its link, and what it would write where that has no undo.

  A run that changed no file hands over the second part alone, with no commit message: nothing to commit is not nothing to approve. Phase 0 ran the loader and no message of yours has carried its **Customisation** list yet ⇒ this summary opens with it, as `SKILL.md` says, `--auto` or not.
- **Read the task again right before that move** — `get_task`, unless `--auto` or `--manual` was typed for this run, which decide without it. Ship mode may have changed on the webapp since phase 0, and the plugin's message for this read is the one that decides STOP-3: `Auto applies to this run.` ⇒ the run ships without waiting, as with `--auto`; anything else, or no message ⇒ STOP-3 waits. Write the move's note for what that message decided.
- `log_progress` onto the def this project uses for *code complete, not yet live* — read the vocabulary from the guide; if the project has no such def, say so and stay in `in_progress` rather than inventing one. Waiting at STOP-3, its note does not stand in for the summary: the person running the command does not read the task's log while the run goes on. **Without the wait — `--auto`, or Ship mode where it applies — the note is where the summary goes**, as below.

That state means **done, waiting for approval or for the deploy to be confirmed live**: it covers the wait for approval, the wait for a pull or merge request to be merged, and the deploy that follows. A run with nothing to deploy enters it too, for the wait alone — even when what it wrote, such as a knowledge unit, can be read the moment it is saved. **`--auto` and Ship mode still enter it**, file or no file: they remove the *waiting*, not the state, and phase 6 moves the task on from there.

→ **STOP-3**: wait for approval, **whether or not there is anything to commit**. Until it comes, **do not commit or push, and do not start phase 6** — not its file, not the knowledge audit, not closing the task, not any step the plan puts after the hand-over. Once approved, carry straight on to phase 6 without asking again. Nobody who can answer reads your reply ⇒ STOP-3 is on whatever flag you were handed: end the command here with the hand-over, as *No one to ask* in `SKILL.md` says, and say in it that the task sits in that def with nothing committed.

**With `--auto`, or Ship mode where the plugin's message for that last read says it applies** ⇒ drop the waiting, not the hand-over. The note of that `log_progress` **is** the hand-over: write the summary above into it whole — the files changed by repo with the commit message you will use, and what the task wrote elsewhere with its link, written `lorvel://` as Lorvel stores links — and say in it that the approval was delegated in advance, by the flag or by the task's Ship mode, not "waiting for approval" when nobody is waiting. The plugin shows that note to the user in chat the moment the call succeeds, with its links made into ones they can open, before anything of phase 6 runs: it is how they see what is about to ship before it ships, so a note that only says a hand-over was given leaves them with nothing to read. Write it in chat as well, opening with the bold line **Hand-over**, where you can: the plugin's message is what makes sure they see it, and yours is what they read in an app that does not show the plugin's. Then go straight on to phase 6, in the same response: a message with no call after it ends your turn, and nobody is waiting to answer. In a project with no such def there is no such call: write the summary in chat instead, opening with the bold line **Hand-over**, before phase 6.

**Going back to change code** — review found something, the pipeline went red, the user asked for a rework — ⇒ move the status back explicitly, targeting the exact def. Sending only the category can be a **silent no-op**: if the task is already in that category, its current def is kept, and the board goes on claiming the work is about to ship. Read the guide for how this project's defs sit inside the categories.
