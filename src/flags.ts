/**
The command-line flags, as meow reads them. `bin.ts` gives the same list to
the launch check, so a yes/no flag such as `--sync` is never taken to need
the word after it.
*/
export const FLAGS = {
  // Left without defaults, so the settings file can set them.
  tempo: { type: 'number', shortFlag: 't' },
  undo: { type: 'number' },
  patch: { type: 'string', shortFlag: 'p' },
  output: { type: 'string' },
  stream: { type: 'string' },
  latency: { type: 'number' },
  loops: { type: 'number', default: 1 },
  force: { type: 'boolean', default: false },
  sync: { type: 'boolean', default: false },
  midi: { type: 'string' },
  key: { type: 'string' },
  fx: { type: 'boolean', default: true },
  fresh: { type: 'boolean', default: false },
} as const

/**
What the launch check needs: `export` writes a file and exits, so it works
in a script, and so does `patches`, which lists the patches.
*/
export const LAUNCH = {
  name: 'tsynth',
  plainCommands: ['export', 'patches'],
  flags: FLAGS,
} as const
