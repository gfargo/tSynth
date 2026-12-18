import test from 'ava'
import { DEFAULT_ARP } from '@gfargo/tsoundkit/arp'
import { DEFAULT_PATCH } from '@gfargo/tsoundkit/patches'
import { arpText, nudgeArp, nudgeRow, SECTIONS, sectionRows } from '../panel.js'
import {
  columnHeight,
  levelBar,
  MAX_COLUMN,
  packColumns,
  pageStrip,
  panelLayout,
} from '../ui/panel.js'

test('the arpeggiator is the last section, with its five settings', (t) => {
  t.is(SECTIONS.at(-1), 'arp')
  t.deepEqual(
    sectionRows('arp').map((row) => row.key),
    ['mode', 'rate', 'octaves', 'gate', 'hold']
  )
  t.true(sectionRows(SECTIONS[0]).every((row) => row.kind === 'patch'))
})

test('the arpeggiator settings turn and stop at their ends', (t) => {
  const arp = { ...DEFAULT_ARP }
  t.not(nudgeArp(arp, 'mode', 1).mode, arp.mode)
  t.is(nudgeArp(arp, 'octaves', -1).octaves, 1)
  t.is(nudgeArp({ ...arp, octaves: 4 }, 'octaves', 1).octaves, 4)
  t.is(nudgeArp(arp, 'gate', 1).gate, 0.55)
  t.is(nudgeArp(arp, 'gate', 1, true).gate, 0.75)
  t.is(nudgeArp({ ...arp, gate: 0.05 }, 'gate', -1).gate, 0.05)
  t.true(nudgeArp(arp, 'hold', 1).hold)
  t.is(arpText({ ...arp, hold: true }, 'hold'), 'on')
})

test('a row turns the patch or the arpeggiator, not both', (t) => {
  const both = { patch: DEFAULT_PATCH, arp: DEFAULT_ARP }
  const patchRow = sectionRows(SECTIONS[0])[0]!
  const turned = nudgeRow(patchRow, both, 1)
  t.not(turned.patch, both.patch)
  t.is(turned.arp, both.arp)
  const arpRow = sectionRows('arp')[0]!
  const arpTurned = nudgeRow(arpRow, both, 1)
  t.is(arpTurned.patch, both.patch)
})

test('a wide window shows every section, in as few columns as fit', (t) => {
  const layout = panelLayout(120, 20, 'arp')
  t.is(layout.pages, 1)
  t.deepEqual(layout.columns.flat(), [...SECTIONS])
  t.true(layout.columns.every((run) => columnHeight(run) <= 20))
  const taller = panelLayout(120, 60, 'arp')
  t.true(taller.columns.length <= layout.columns.length)
})

test('a small window pages through, showing the focused section', (t) => {
  for (const focus of SECTIONS) {
    const layout = panelLayout(40, 9, focus)
    t.true(layout.columns.flat().includes(focus))
    t.true(layout.pages > 1)
  }

  t.deepEqual(packColumns(9).flat(), [...SECTIONS])
})

test('a big window spreads the sections out rather than leave a gap', (t) => {
  const layout = panelLayout(118, 29, 'oscillators')
  t.is(layout.pages, 1)
  t.true(layout.columns.length >= 4)
  t.true(layout.columnWidth <= MAX_COLUMN)
})

test('a panel on more than one page says so, and what Tab reaches', (t) => {
  const layout = panelLayout(58, 15, 'oscillators')
  t.true(layout.pages > 1)
  t.deepEqual(layout.hidden, ['voice', 'arp'])
  t.is(pageStrip(layout), '1/2  Tab → voice, arpeggiator')
  // Every page has the same columns.
  const last = panelLayout(58, 15, 'arp')
  t.is(last.columnWidth, layout.columnWidth)
  t.is(pageStrip(panelLayout(118, 29, 'arp')), '')
})

test('a level bar is as wide as asked', (t) => {
  t.is(levelBar(0, 8), '········')
  t.is(levelBar(1, 8), '████████')
  t.is([...levelBar(0.3, 8)].length, 8)
})
