// Which git subcommands a Bash command line runs: the brake waits on `push`, and
// a run is shipping once a `commit` or a `push` went through. A rough shell
// reading, quote-aware so a commit message that mentions a push is no push: it
// splits on `;`, `&`, `|`, parentheses, backticks and new lines, reads the line
// a shell runs with `-c` or `eval` runs, and expands nothing else: a push behind
// an alias, a variable or a script is not seen.

/** git's options that take their value as the next word. */
const WITH_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env'])
/** Shells whose `-c` runs a command line of its own. */
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh'])
/** How deep a `bash -c "sh -c '…'"` is read. */
const MAX_DEPTH = 3

/** The simple commands of a command line, each as its words with the quotes taken off. */
export function commandsIn(line: string): string[][] {
  const commands: string[][] = [[]]
  let word: string | null = null
  let quote: '"' | "'" | null = null
  const endWord = () => {
    if (word !== null) {
      commands[commands.length - 1]!.push(word)
      word = null
    }
  }
  for (let at = 0; at < line.length; at++) {
    const char = line[at]!
    if (quote !== null) {
      if (char === quote) {
        quote = null
      } else if (char === '\\' && quote === '"' && at + 1 < line.length) {
        at += 1
        word = (word ?? '') + line[at]
      } else {
        word = (word ?? '') + char
      }
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      word = word ?? ''
    } else if (char === '\\' && line[at + 1] === '\n') {
      // A line continuation: the two characters are not there.
      at += 1
    } else if (char === '\\' && at + 1 < line.length) {
      at += 1
      word = (word ?? '') + line[at]
    } else if (char === '\n' || char === ';' || char === '&' || char === '|' || char === '(' || char === ')' || char === '`') {
      endWord()
      if (commands[commands.length - 1]!.length > 0) {
        commands.push([])
      }
    } else if (/\s/.test(char)) {
      endWord()
    } else {
      word = (word ?? '') + char
    }
  }
  endWord()

  return commands.filter(words => words.length > 0)
}

function baseName(word: string): string {
  return word.slice(word.lastIndexOf('/') + 1)
}

/** git's subcommand in one simple command: `git -C dir push` gives `push`. */
function subcommandIn(words: string[]): string[] {
  const at = words.findIndex(word => baseName(word) === 'git')
  if (at < 0) {
    return []
  }
  let next = at + 1
  while (next < words.length && words[next]!.startsWith('-')) {
    next += WITH_VALUE.has(words[next]!) ? 2 : 1
  }
  const subcommand = words[next]

  return subcommand === undefined ? [] : [subcommand]
}

/** The command line a simple command runs in turn: `bash -lc '<line>'`, or `eval <words>`. */
function innerLine(words: string[]): string | null {
  const at = words.findIndex(word => word === 'eval' || SHELLS.has(baseName(word)))
  if (at < 0) {
    return null
  }
  if (words[at] === 'eval') {
    return words.slice(at + 1).join(' ')
  }
  const flag = words.findIndex((word, index) => index > at && /^-[a-z]*c[a-z]*$/.test(word))

  return flag < 0 ? null : (words[flag + 1] ?? null)
}

function subcommandsAt(line: string, depth: number): string[] {
  return commandsIn(line).flatMap(words => {
    const inner = depth < MAX_DEPTH ? innerLine(words) : null

    return [...subcommandIn(words), ...(inner === null ? [] : subcommandsAt(inner, depth + 1))]
  })
}

/** The git subcommands a command line runs, through `sh -c` and `eval` too. */
export function gitSubcommands(line: string): string[] {
  return subcommandsAt(line, 0)
}

export function isGitPush(line: string): boolean {
  return gitSubcommands(line).includes('push')
}

export function isGitCommit(line: string): boolean {
  return gitSubcommands(line).includes('commit')
}
