# When the loader's output is gone

Read this only when you cannot see what phase 0 found — the loader's output, or that neither file exists. A session that was resumed and then compacted loses both, along with `SKILL.md` itself. The plugin's loader has to run again before phase 2 decides STOP-2, phase 4 picks the review tool, or any phase runs the sections a customisation adds.

1. Check the two names with Bash, where `<folder>` is the folder this session was opened in:

       ls -d -- '<folder>/.lorvel/task-work.md' '<folder>/.lorvel/task-work.local.md'

   An error for both ⇒ neither exists: there is no customisation. Stop here, and say nothing about it.
2. Either listed ⇒ run the loader with Bash, in exactly this shape. `<plugin folder>` is the folder that holds `skills/` — this file is `skills/task-work/reference/customisation.md` inside it.

       "<plugin folder>/scripts/lorvel-load" task-work <<'LORVEL_SESSION_FOLDER'
       <folder>
       LORVEL_SESSION_FOLDER

   What it prints applies as `SKILL.md` says, sections included.
3. The call is refused or fails ⇒ customisation is off for the rest of this run. Say so in one line. STOP-2 then follows only the flags typed for this run, and phase 4 picks its review tooling as it would with none set.

Never open a file in `.lorvel/` yourself — not with Read, cat or anything else. The loader is what checks those files before their text reaches you.
