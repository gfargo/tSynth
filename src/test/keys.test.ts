import test from 'ava'
import { keyClashes } from '@gfargo/tsoundkit/keymap'
import { APP_KEYS, KEYS, midiForKey, sharedAction } from '../keys.js'
import { HELP_SECTIONS, helpTextLine } from '../ui/help.js'

const press = (
  char: string,
  name?: 'return' | 'space' | 'backspace',
  shift = false
) => ({ char, name, shift, ctrl: false, meta: false, type: undefined })

test('no tSynth key lands on a shared key', (t) => {
  t.deepEqual(keyClashes({ ...KEYS, ...APP_KEYS }), [])
})

test('the note keys play from C, as in tPiano', (t) => {
  t.is(midiForKey('a', 4), 60)
  t.is(midiForKey('w', 4), 61)
  t.is(midiForKey('k', 4), 72)
  t.is(midiForKey("'", 4), 77)
  t.is(midiForKey('a', 1), 24)
  t.is(midiForKey('z', 4), undefined)
})

test('the shared keys do what they do in the other apps', (t) => {
  t.is(sharedAction(press('', 'space')), 'playStop')
  t.is(sharedAction(press('', 'return')), 'record')
  t.is(sharedAction(press('', 'backspace')), 'takeBackNote')
  t.is(sharedAction(press('9')), 'exportMidi')
  t.is(sharedAction(press('/')), 'help')
  t.is(sharedAction(press('/', undefined, true)), 'help')
  t.is(sharedAction(press('q')), undefined)
  t.is(sharedAction(press('[')), undefined)
  t.is(sharedAction(press(']')), undefined)
})

test('the octave keys are Z X and [ ], and the help says so', (t) => {
  t.deepEqual(
    APP_KEYS['octave']?.keys.map(({ char }) => char),
    ['z', 'x', '[', ']']
  )
  const play = HELP_SECTIONS.find(([title]) => title === 'Play')?.[1] ?? []
  t.true(play.some(([key]) => key === 'Z X  [ ]'))
})

test('every key in the --help text keeps a space before what it does', (t) => {
  for (const [, keys] of HELP_SECTIONS) {
    for (const [key, what] of keys) {
      const line = helpTextLine(key, what)
      t.true(line.includes(`${key} `) || line.includes(`${key}\n`), key)
      t.true(line.endsWith(what))
    }
  }

  t.is(
    helpTextLine('Delete, Shift+Backspace', 'take back'),
    `    Delete, Shift+Backspace\n${' '.repeat(21)}take back`
  )
})

test('M mutes, as in tPiano, and the help says so', (t) => {
  t.is(sharedAction(press('m')), undefined)
  t.is(midiForKey('m', 4), undefined)
  t.deepEqual(
    APP_KEYS['mute']?.keys.map(({ char }) => char),
    ['m']
  )
  const app = HELP_SECTIONS.find(([title]) => title === 'App')?.[1] ?? []
  t.true(app.some(([key, what]) => key === 'M' && what === 'mute on / off'))
})
