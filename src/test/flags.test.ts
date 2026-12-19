import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import test from 'ava'

const bin = path.join(import.meta.dirname, '..', 'bin.js')

// Runs the real command with a home of its own and no terminal.
const run = (...arguments_: string[]) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tsynth-flags-'))
  const result = spawnSync(process.execPath, [bin, ...arguments_], {
    encoding: 'utf8',
    env: {
      ...process.env,
      /* eslint-disable @typescript-eslint/naming-convention -- environment variables */
      HOME: home,
      XDG_CONFIG_HOME: path.join(home, 'config'),
      APPDATA: path.join(home, 'config'),
      /* eslint-enable @typescript-eslint/naming-convention */
    },
  })
  return {
    status: result.status,
    stderr: result.stderr.trimEnd(),
  }
}

test('a flag typed twice exits 2 with one line', (t) => {
  const { status, stderr } = run('-t', '1', '-t', '2')
  t.is(status, 2)
  t.is(stderr.split('\n').length, 1)
  t.regex(stderr, /tempo/v)
})

test('an unknown flag exits 2 with one line naming it', (t) => {
  const { status, stderr } = run('--tmepo', '100')
  t.is(status, 2)
  t.is(stderr.split('\n').length, 1)
  t.regex(stderr, /--tmepo/v)
})

test('without a terminal the app says so after the flags are read', (t) => {
  const { status, stderr } = run()
  t.is(status, 1)
  t.regex(stderr, /tsynth needs an interactive terminal/v)
})
