import test from 'ava'
import { Looper } from '@gfargo/tsoundkit/looper'
import {
  appsNews,
  type SyncChange,
  type SyncGrid,
  type SyncPort,
  type SyncRole,
} from '@gfargo/tsoundkit/sync'
import { SynthEngine } from '../engine.js'
import {
  SYNC_APP,
  streamClock,
  SynthSync,
  type SynthSyncOptions,
} from '../sync.js'
import { RATE } from './helpers.js'

class FakeLink implements SyncPort {
  grid: SyncGrid = { tempo: 100, beatsPerBar: 4, anchor: 1000.5 }
  closed = false
  readonly now = 1000
  private readonly listeners = new Set<(change: SyncChange) => void>()

  constructor(
    public role: SyncRole,
    public apps: string[]
  ) {}

  setTempo(tempo: number): void {
    this.grid = { ...this.grid, tempo }
  }

  onChange(listener: (change: SyncChange) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  close(): void {
    this.closed = true
  }

  tell(change: Partial<SyncChange> & Pick<SyncChange, 'reason'>): void {
    if (change.grid) {
      this.grid = change.grid
    }

    for (const listener of this.listeners) {
      listener({ grid: this.grid, ...change })
    }
  }
}

const setup = (
  role: SyncRole = 'follower',
  extra: Partial<Pick<SynthSyncOptions, 'problem' | 'resolve'>> = {}
) => {
  const engine = new SynthEngine(RATE)
  engine.heardFrame = () => engine.frame
  const looper = new Looper(engine, { tempo: 120 })
  const link = new FakeLink(role, ['tpiano', 'tsynth'])
  const said: string[] = []
  let changes = 0
  const sync = new SynthSync({
    link,
    clock: {
      heardAt: (frame) => 1000 + frame / RATE,
      frameHeardAt: (time) => (time - 1000) * RATE,
    },
    looper,
    ...extra,
    say(message) {
      said.push(message)
    },
    changed() {
      changes++
    },
  })
  return { engine, looper, link, sync, said, changes: () => changes }
}

test('who joined or left', (t) => {
  t.is(
    appsNews(['tbass'], ['tbass', 'tdrums'], SYNC_APP),
    'tdrums joined in time'
  )
  t.is(appsNews(['tbass', 'tdrums'], ['tbass'], SYNC_APP), 'tdrums left')
  t.is(appsNews(['tbass'], ['tbass'], SYNC_APP), undefined)
})

test('the stream clock turns frames into times on the link and back', (t) => {
  const stream = { now: () => 10, heardDelay: 0.05 }
  const clock = streamClock({ now: 1000 }, stream, 8000)
  t.is(clock.heardAt(8000), 1000 - 10 + 0.05 + 1)
  const time = clock.heardAt(1234)
  t.is(Math.round(clock.frameHeardAt(time)), 1234)
})

test('a follower takes the leader’s tempo and says who changed it', (t) => {
  const { looper, link, said } = setup()
  t.is(looper.tempo, 100)
  link.tell({
    reason: 'tempo',
    app: 'tpiano',
    grid: { ...link.grid, tempo: 132 },
  })
  t.is(looper.tempo, 132)
  t.true(said.includes('tpiano set the tempo to 132 BPM'))
})

test('apps joining and the leader leaving are news', (t) => {
  const { link, sync, said, changes } = setup()
  link.apps = ['tpiano', 'tsynth', 'tdrums']
  link.tell({ reason: 'apps' })
  t.true(said.includes('tdrums joined in time'))
  link.role = 'leader'
  link.apps = ['tsynth', 'tdrums']
  link.tell({ reason: 'leader' })
  t.true(said.includes('The leader quit, so tSynth leads now'))
  t.true(changes() >= 2)
  t.true(sync.status(80).startsWith('sync: '))
})

test('a tempo out of reach is out of time, says so and clears', (t) => {
  const problems: string[] = []
  let resolved = 0
  const { link, sync } = setup('follower', {
    problem(message) {
      problems.push(message)
    },
    resolve() {
      resolved++
    },
  })
  link.tell({
    reason: 'tempo',
    app: 'tpiano',
    grid: { ...link.grid, tempo: 300 },
  })
  t.false(sync.inTime)
  t.regex(sync.status(80), /out of time/v)
  t.deepEqual(problems, [
    "The others play at 300 BPM; tSynth goes from 40 to 240, so it can't keep in time",
  ])
  link.tell({
    reason: 'tempo',
    app: 'tpiano',
    grid: { ...link.grid, tempo: 120 },
  })
  t.true(sync.inTime)
  t.is(resolved, 1)
})

test('the loop never follows the others past 240 BPM', (t) => {
  const { looper, link, sync } = setup()
  t.is(looper.tempo, 100)
  link.tell({
    reason: 'tempo',
    app: 'tpiano',
    grid: { ...link.grid, tempo: 300 },
  })
  // The follower owns the tempo: the loop is held at 240, never 300.
  t.is(looper.tempo, 240)
  t.false(sync.inTime)
  link.tell({
    reason: 'tempo',
    app: 'tpiano',
    grid: { ...link.grid, tempo: 200 },
  })
  t.is(looper.tempo, 200)
  t.true(sync.inTime)
})

test('closing lets go of the link', (t) => {
  const { link, sync } = setup()
  sync.close()
  t.true(link.closed)
})
