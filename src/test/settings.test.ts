import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'ava'
import { outputNameProblem } from '../output.js'
import { readSettings, tempoProblem } from '../settings.js'

const settingsFile = (settings: Record<string, unknown>) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'tsynth-'))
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
