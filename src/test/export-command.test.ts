import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import test from 'ava'
import { serializeLoop, type KeptLoop } from '@gfargo/tsoundkit/loop-file'
import { temporaryFolder } from '@gfargo/tsoundkit/testing'

const BIN = fileURLToPath(new URL('../bin.js', import.meta.url))

const LOOP: KeptLoop = {
  tempo: 120,
  quantize: 'off',
  click: false,
  loopTicks: 384,
  layers: [[{ midi: 60, tick: 0, length: 96, velocity: 100 }]],
}

/**
A config folder with a kept loop and, if given, an exportFolder setting, and
an empty folder to run from.
*/
const setup = (settings: Record<string, unknown> = {}) => {
  const made = temporaryFolder('tsynth-')
  const root = fs.realpathSync(made)
  const config = path.join(root, 'config')
  const cwd = path.join(root, 'cwd')
  fs.mkdirSync(path.join(config, 'tsynth'), { recursive: true })
  fs.mkdirSync(cwd)
  fs.writeFileSync(
    path.join(config, 'tsynth', 'loop.json'),
    serializeLoop(LOOP)
  )
  fs.writeFileSync(
    path.join(config, 'tsynth', 'settings.json'),
    JSON.stringify(settings)
  )
  const environment = Object.fromEntries([
    ...Object.entries(process.env),
    ['TSOUNDKIT_CONFIG_DIR', config],
  ])
  const run = (...names: string[]) =>
    spawnSync(process.execPath, [BIN, 'export', ...names], {
      cwd,
      encoding: 'utf8',
      env: environment,
    })
  return { root, cwd, run }
}

test('export with no name saves in the exportFolder, made if missing', (t) => {
  const { root, cwd, run } = setup({ exportFolder: 'made/here' })
  const result = run()
  t.is(result.status, 0, result.stderr)
  // A relative exportFolder is relative to the settings file.
  const folder = path.join(root, 'config', 'tsynth', 'made', 'here')
  const files = fs.readdirSync(folder)
  t.is(files.length, 1)
  t.regex(files[0]!, /^tsynth-loop-.+\.wav$/v)
  t.deepEqual(fs.readdirSync(cwd), [])
})

test('export with no name and no exportFolder saves in the current folder', (t) => {
  const { cwd, run } = setup()
  const result = run()
  t.is(result.status, 0, result.stderr)
  t.regex(fs.readdirSync(cwd)[0]!, /^tsynth-loop-.+\.wav$/v)
})

test('export with a name saves where it names, not in the exportFolder', (t) => {
  const unused = path.join(os.tmpdir(), 'tsynth-elsewhere-unused')
  const { root, cwd, run } = setup({
    exportFolder: unused,
  })
  const result = run('mine.wav')
  t.is(result.status, 0, result.stderr)
  t.deepEqual(fs.readdirSync(cwd), ['mine.wav'])
  t.false(fs.existsSync(unused))
  const target = path.join(root, 'elsewhere.mid')
  const nested = run(target)
  t.is(nested.status, 0, nested.stderr)
  t.true(fs.existsSync(target))
})
