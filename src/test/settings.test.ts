import fs from 'node:fs'
import path from 'node:path'
import test from 'ava'
import { temporaryFolder } from '@gfargo/tsoundkit/testing'
import { outputNameProblem } from '../output.js'
import {
  midiProblem,
  readSettings,
  startOptions,
  tempoProblem,
} from '../settings.js'

const settingsFile = (settings: Record<string, unknown>) => {
  const folder = temporaryFolder('tsynth-')
  const file = path.join(folder, 'settings.json')
  fs.writeFileSync(file, JSON.stringify(settings))
  return file
}

test('a tempo out of range names the flag, the unit and the range', (t) => {
  t.is(tempoProblem(undefined), undefined)
  t.is(tempoProblem(40), undefined)
  t.is(tempoProblem(240), undefined)
  t.is(
    tempoProblem(300),
    '--tempo must be a number of beats per minute from 40 to 240'
  )
})

test('an output tSynth has no player for lists the ones it has', (t) => {
  t.is(outputNameProblem('none', 'linux'), undefined)
  t.regex(outputNameProblem('nope', 'linux')!, /^--output must be one of: /v)
})

test('the settings file skips a value with the same reason as its flag', (t) => {
  const file = settingsFile({
    tempo: 300,
    latency: 5,
    undo: -1,
    output: 'nope',
    exportFolder: ' ',
  })
  const { values, problems } = readSettings(file)
  t.deepEqual(values, {})
  t.true(
    problems.includes(
      `"tempo" in ${file} must be a number of beats per minute from 40 to 240, so it was skipped`
    )
  )
  t.true(
    problems.includes(
      `"latency" in ${file} must be a number of seconds from 0 to 2, so it was skipped`
    )
  )
  t.true(
    problems.includes(`"exportFolder" in ${file} is empty, so it was skipped`)
  )
  t.true(
    problems.some((problem) =>
      problem.startsWith(`"undo" in ${file} must be a whole number from 0 to `)
    )
  )
  t.true(
    problems.some((problem) =>
      problem.startsWith(`"output" in ${file} must be one of: `)
    )
  )
  t.is(problems.length, 5)
})

test('the settings file keeps values that are fine', (t) => {
  const file = settingsFile({ tempo: 90, latency: 0.06, exportFolder: 'out' })
  const { values, problems } = readSettings(file)
  t.deepEqual(problems, [])
  t.is(values.tempo, 90)
  t.is(values.latency, 0.06)
  t.is(values.exportFolder, path.join(path.dirname(file), 'out'))
})

test('a player in the settings file warns that tSynth has no use for it', (t) => {
  const file = settingsFile({ player: 'afplay', latency: 0.1 })
  const { values, problems } = readSettings(file)
  t.deepEqual(values, { latency: 0.1 })
  t.deepEqual(problems, [
    `"player" in ${file} has no effect in tSynth, so it was skipped`,
  ])
})

test('midi is auto unless the file or --midi says otherwise', (t) => {
  t.is(startOptions({}, {}).midi, 'auto')
  const { values, problems } = readSettings(settingsFile({ midi: 'keystep' }))
  t.deepEqual(problems, [])
  t.is(startOptions(values, { midi: undefined }).midi, 'keystep')
  t.is(startOptions(values, { midi: 'off' }).midi, 'off')
  t.is(midiProblem('keystep'), undefined)
  t.regex(midiProblem('')!, /^--midi must be/v)
  t.is(readSettings(settingsFile({ midi: ' ' })).problems.length, 1)
})

test('playerBuffer and keys are read, and a bad playerBuffer is skipped', (t) => {
  const good = readSettings(
    settingsFile({ playerBuffer: 2, keys: { record: 'r' } })
  )
  t.deepEqual(good.problems, [])
  t.deepEqual(good.values, { playerBuffer: 2, keys: { record: 'r' } })

  const file = settingsFile({ playerBuffer: 9 })
  const bad = readSettings(file)
  t.deepEqual(bad.values, {})
  t.is(bad.problems.length, 1)
  t.regex(bad.problems[0]!, /^"playerBuffer" in .* so it was skipped$/v)
})
