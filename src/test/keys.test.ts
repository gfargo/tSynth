import test from 'ava'
import { keyHelpLine } from '@gfargo/tsoundkit/help-text'
import { keyClashes, unexpectedKeyDifferences } from '@gfargo/tsoundkit/keymap'
import { APP_KEYS, KEYS, midiForKey, sharedAction } from '../keys.js'
import { helpSections } from '../ui/help.js'

const press = (
  char: string,
  name?: 'return' | 'space' | 'backspace',
  shift = false
) => ({ char, name, shift, ctrl: false, meta: false, type: undefined })

test('tSynth differs from the shared keys only where tSoundKit expects', (t) => {
  t.deepEqual(unexpectedKeyDifferences('tsynth', KEYS, APP_KEYS), [])
})

// Also checks tSynth's own keys against each other and against its own
// shared map, such as the plain / that opens the help.
test('no tSynth key lands on another of its keys', (t) => {
  t.deepEqual(keyClashes({ ...KEYS, ...APP_KEYS }), [])
})

test('Ctrl+Y brings back, beside Backspace in the help', (t) => {
  t.is(
    sharedAction({
      char: 'y',
      name: undefined,
      shift: false,
      ctrl: true,
      meta: false,
      type: undefined,
    }),
    'bringBack'
  )
  t.is(sharedAction(press('y')), undefined)
  const loop = helpSections().find(([title]) => title === 'Loop')?.[1] ?? []
  const keys = loop.map(([key]) => key)
  t.is(keys.indexOf('Ctrl+Y'), keys.indexOf('Backspace') + 2)
  t.true(
    loop.some(
      ([key, what]) =>
        key === 'Ctrl+Y' &&
        what === 'bring back what was taken back, or a patch'
    )
  )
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
  const play = helpSections().find(([title]) => title === 'Play')?.[1] ?? []
  t.true(play.some(([key]) => key === 'Z X  [ ]'))
})

test('every key in the --help text keeps a space before what it does', (t) => {
  for (const [, keys] of helpSections()) {
    for (const [key, what] of keys) {
      const line = keyHelpLine(key, what)
      t.true(line.includes(`${key} `) || line.includes(`${key}\n`), key)
      t.true(line.endsWith(what))
    }
  }

  t.is(
    keyHelpLine('Delete, Shift+Backspace', 'take back'),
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
  const app = helpSections().find(([title]) => title === 'App')?.[1] ?? []
  t.true(app.some(([key, what]) => key === 'M' && what === 'mute on / off'))
})

test('* snaps the loop and 8 picks the grid, and the help says which', (t) => {
  t.is(sharedAction(press('8')), 'quantize')
  t.is(sharedAction(press('8', undefined, true)), 'snapLoop')
  const loop = new Map(
    helpSections()
      .find(([title]) => title === 'Loop')![1]
      .map(([key, what]) => [what, key])
  )
  t.is(loop.get('grid for new notes'), '8')
  t.is(loop.get('snap the loop to the grid'), '*')
})

test('Alt with a shared key does what the key does, for Mac terminals that send Alt with every key', (t) => {
  t.is(sharedAction({ ...press('', 'space'), meta: true }), 'playStop')
})
