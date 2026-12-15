import test from 'ava'
import { keyClashes } from '@gfargo/tsoundkit/keymap'
import { APP_KEYS, KEYS, midiForKey, sharedAction } from '../keys.js'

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
})
