import React from 'react'
import type { ArpSettings } from '@gfargo/tsoundkit/arp'
import { Box, Text } from '@gfargo/tsoundkit/ink'
import { patchParam, type Patch } from '@gfargo/tsoundkit/patches'
import {
  rowText,
  sectionRows,
  sectionTitle,
  SECTIONS,
  type PanelRow,
  type Section,
} from '../panel.js'
import { COLORS } from './theme.js'

/**
The narrowest a column of the panel gets: a row's name and value.
*/
export const MIN_COLUMN = 18

/**
Room for a level bar beside the value, when a column is this wide.
*/
const BAR_FROM = 24

/**
The widest a column needs to be: a row's name, its value and a full level
bar. Wider columns would only leave a gap.
*/
export const MAX_COLUMN = 32

const GAP = 1

/**
How many lines a section takes: its title and its rows.
*/
export const sectionHeight = (section: Section): number =>
  1 + sectionRows(section).length

/**
The sections in `columns` columns, in order, as evenly tall as they can be.
*/
export const panelColumns = (columns: number): Section[][] => {
  const heights = SECTIONS.map((section) => sectionHeight(section))
  const count = Math.max(1, Math.min(columns, SECTIONS.length))
  let best: Section[][] = [[...SECTIONS]]
  let bestHeight = Infinity
  // Every way to cut the list into `count` runs; there are few sections.
  const cut = (from: number, left: number, runs: Section[][]): void => {
    if (left === 1) {
      const all = [...runs, SECTIONS.slice(from)]
      const tallest = Math.max(...all.map((run) => columnHeight(run)))
      if (tallest < bestHeight) {
        bestHeight = tallest
        best = all
      }

      return
    }

    for (let end = from + 1; end <= SECTIONS.length - left + 1; end++) {
      cut(end, left - 1, [...runs, SECTIONS.slice(from, end)])
    }
  }

  cut(0, count, [])
  return heights.length > 0 ? best : []
}

/**
How tall a column is, with a blank line between its sections.
*/
export const columnHeight = (run: readonly Section[]): number => {
  let total = Math.max(0, run.length - 1)
  for (const section of run) {
    total += sectionHeight(section)
  }

  return total
}

export type PanelLayout = {
  readonly columns: Section[][]
  readonly columnWidth: number
  /**
  How many pages of columns the sections take, and the one shown: the one
  with the focused section.
  */
  readonly pages: number
  readonly page: number
  /**
  The sections on the other pages, which Tab reaches, in order.
  */
  readonly hidden: Section[]
}

/**
The sections in columns no taller than `height`, in order, a new column
whenever the next section won't fit.
*/
export const packColumns = (height: number): Section[][] => {
  const columns: Section[][] = []
  let run: Section[] = []
  for (const section of SECTIONS) {
    if (run.length > 0 && columnHeight([...run, section]) > height) {
      columns.push(run)
      run = []
    }

    run.push(section)
  }

  columns.push(run)
  return columns
}

/**
How the panel fits in `width` by `height`: in as few columns as keep it
that short, but none wider than a row needs, so a wide window spreads the
sections out instead of leaving a gap; or, when it can't be that short, a
page of columns at a time, the focused section's page, with a line under
them saying what Tab reaches on the others. Every page has the same
columns, so nothing moves sideways as Tab turns them.
*/
export const panelLayout = (
  width: number,
  height: number,
  focus: Section
): PanelLayout => {
  const most = Math.max(
    1,
    Math.min(SECTIONS.length, Math.floor((width + GAP) / (MIN_COLUMN + GAP)))
  )
  const widthFor = (count: number) =>
    Math.floor((width - GAP * (count - 1)) / count)
  for (let count = 1; count <= most; count++) {
    const columns = panelColumns(count)
    if (
      Math.max(...columns.map((run) => columnHeight(run))) <= height &&
      (count === most || widthFor(count) <= MAX_COLUMN)
    ) {
      return {
        columns,
        columnWidth: Math.min(MAX_COLUMN, widthFor(count)),
        pages: 1,
        page: 0,
        hidden: [],
      }
    }
  }

  // One line goes to saying what the other pages hold.
  const packed = packColumns(Math.max(1, height - 1))
  const pages = Math.ceil(packed.length / most)
  const at = packed.findIndex((run) => run.includes(focus))
  const page = Math.floor(at / most)
  const columns = packed.slice(page * most, (page + 1) * most)
  const shown = new Set(columns.flat())
  return {
    columns,
    columnWidth: Math.min(MAX_COLUMN, widthFor(most)),
    pages,
    page,
    hidden: SECTIONS.filter((section) => !shown.has(section)),
  }
}

/**
The line under a panel that takes more than one page: which page this is,
and the sections Tab reaches on the others.
*/
export const pageStrip = (layout: PanelLayout): string =>
  layout.pages > 1
    ? `${layout.page + 1}/${layout.pages}  Tab → ${layout.hidden
        .map((section) => sectionTitle(section))
        .join(', ')}`
    : ''

/**
A level as a bar `width` characters wide, in eighths.
*/
export const levelBar = (value: number, width: number): string => {
  const eighths = Math.round(Math.max(0, Math.min(1, value)) * width * 8)
  const full = Math.floor(eighths / 8)
  const part = eighths % 8
  return (
    '█'.repeat(full) +
    (part > 0 ? ' ▏▎▍▌▋▊▉'[part]! : '') +
    '·'.repeat(Math.max(0, width - full - (part > 0 ? 1 : 0)))
  )
}

/**
Where a number setting sits in its range, 0 to 1, or undefined for a
choice.
*/
const rowLevel = (row: PanelRow, patch: Patch): number | undefined => {
  if (row.kind !== 'patch') {
    return undefined
  }

  const param = patchParam(row.key)
  return param.kind === 'number'
    ? ((patch[row.key] as number) - param.min) / (param.max - param.min)
    : undefined
}

export type PanelProps = {
  readonly patch: Patch
  readonly arp: ArpSettings
  readonly arpOn: boolean
  readonly focus: Section
  readonly rowIndex: (section: Section) => number
  readonly width: number
  readonly height: number
}

/**
The patch's settings and the arpeggiator's, in sections. The focused
section's title is lit and its picked row shown in reverse.
*/
export default function Panel(props: PanelProps) {
  const layout = panelLayout(props.width, props.height, props.focus)
  const strip = pageStrip(layout)
  return (
    <Box flexDirection="column">
      <Box flexDirection="row" gap={GAP}>
        {layout.columns.map((run) => (
          <Box
            key={run.join(',')}
            flexDirection="column"
            width={layout.columnWidth}
            gap={1}
          >
            {run.map((section) => (
              <SectionBox
                key={section}
                {...props}
                section={section}
                width={layout.columnWidth}
              />
            ))}
          </Box>
        ))}
      </Box>
      {strip === '' ? null : (
        <Text dimColor wrap="truncate-end">
          {`  ${strip}`}
        </Text>
      )}
    </Box>
  )
}

function SectionBox({
  section,
  patch,
  arp,
  arpOn,
  focus,
  rowIndex,
  width,
}: PanelProps & { readonly section: Section }) {
  const focused = section === focus
  const picked = rowIndex(section)
  const title = sectionTitle(section)
  const off = section === 'arp' && !arpOn
  return (
    <Box flexDirection="column">
      <Text
        bold={focused}
        color={focused ? COLORS.brand : undefined}
        dimColor={!focused}
        wrap="truncate-end"
      >
        {focused ? '▸ ' : '  '}
        {title}
        {off ? ' off' : ''}
      </Text>
      {sectionRows(section).map((row, index) => {
        const value = rowText(row, patch, arp)
        const level = rowLevel(row, patch)
        const bar = Math.min(12, width - MIN_COLUMN - 2)
        const showBar = width >= BAR_FROM && level !== undefined
        const isPicked = focused && index === picked
        return (
          <Text key={row.key} wrap="truncate-end" dimColor={off && !isPicked}>
            {' '}
            <Text inverse={isPicked}>
              {` ${row.label.padEnd(7)} ${value.padEnd(8)}`}
            </Text>
            {showBar ? (
              <Text color={COLORS.bar}>{` ${levelBar(level, bar)}`}</Text>
            ) : null}
          </Text>
        )
      })}
    </Box>
  )
}
