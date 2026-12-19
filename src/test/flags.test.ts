import { fileURLToPath } from 'node:url'
import { runCli } from '@gfargo/tsoundkit/testing'
import test from 'ava'

const bin = fileURLToPath(new URL('../bin.js', import.meta.url))

test('a flag typed twice exits 2 with one line', (t) => {
  const { code, stderr } = runCli(bin, ['-t', '1', '-t', '2'])
  t.is(code, 2)
  t.is(stderr.trimEnd().split('\n').length, 1)
  t.regex(stderr, /tempo/v)
})

test('an unknown flag exits 2 with one line naming it', (t) => {
  const { code, stderr } = runCli(bin, ['--tmepo', '100'])
  t.is(code, 2)
  t.is(stderr.trimEnd().split('\n').length, 1)
  t.regex(stderr, /--tmepo/v)
})

test('without a terminal the app says so after the flags are read', (t) => {
  const { code, stderr } = runCli(bin)
  t.is(code, 1)
  t.regex(stderr, /tsynth needs an interactive terminal/v)
})
