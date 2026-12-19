import test from 'ava'
import { applyKeysSetting } from '@gfargo/tsoundkit/keymap'
import { footerText } from '../ui/app.js'
import { APP_KEYS, KEYS, sharedAction } from '../keys.js'
import { helpNotesText, helpSections } from '../ui/help.js'

// These change the shared KEYS, so they run one after another, the refusal
// first, while the keys are still the defaults.
test.serial(
  'a key that clashes with an app key is refused with a startup problem',
  (t) => {
    // `a` plays a note.
    const problems = applyKeysSetting(
      KEYS,
      { record: 'a' },
      { own: APP_KEYS, app: 'tSynth', source: 'settings.json' }
    )
    t.is(problems.length, 1)
    t.regex(problems[0]!, /record/v)
    t.is(
      sharedAction({
        char: '',
        name: 'return',
        shift: false,
        ctrl: false,
        meta: false,
        type: undefined,
      }),
      'record'
    )
    t.regex(footerText(false, 120), /Enter rec/v)
  }
)

test.serial('a bound key shows in the footer, the help and its notes', (t) => {
  const problems = applyKeysSetting(
    KEYS,
    { record: 'r' },
    { own: APP_KEYS, app: 'tSynth', source: 'settings.json' }
  )
  // `r` holds the arpeggio in tSynth, so it's taken too.
  t.is(problems.length, 1)

  const free = applyKeysSetting(
    KEYS,
    { record: 'n' },
    { own: APP_KEYS, app: 'tSynth', source: 'settings.json' }
  )
  t.deepEqual(free, [])
  t.is(
    sharedAction({
      char: 'n',
      name: undefined,
      shift: false,
      ctrl: false,
      meta: false,
      type: undefined,
    }),
    'record'
  )
  t.regex(footerText(false, 120), /N rec/v)
  t.notRegex(footerText(false, 120), /Enter rec/v)
  const loop = helpSections().find(([title]) => title === 'Loop')![1]
  t.true(loop.some(([key, what]) => key === 'N' && what.startsWith('record')))
  t.regex(helpNotesText()[0]!, /^N records from your first note/v)
})
