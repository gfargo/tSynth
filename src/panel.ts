import { ARP_MODES, ARP_RATES, type ArpSettings } from '@gfargo/tsoundkit/arp'
import {
  nudgePatch,
  paramText,
  PATCH_SECTIONS,
  sectionParams,
  type Patch,
  type PatchKey,
} from '@gfargo/tsoundkit/patches'

/**
The panel's sections: the patch's, then the arpeggiator's.
*/
export const SECTIONS = [...PATCH_SECTIONS, 'arp'] as const

export type Section = (typeof SECTIONS)[number]

export type ArpKey = keyof ArpSettings

/**
One row of the panel.
*/
export type PanelRow =
  | { kind: 'patch'; key: PatchKey; label: string }
  | { kind: 'arp'; key: ArpKey; label: string }

const ARP_ROWS: readonly PanelRow[] = [
  { kind: 'arp', key: 'mode', label: 'mode' },
  { kind: 'arp', key: 'rate', label: 'rate' },
  { kind: 'arp', key: 'octaves', label: 'octaves' },
  { kind: 'arp', key: 'gate', label: 'gate' },
  { kind: 'arp', key: 'hold', label: 'hold' },
]

/**
The rows of one section, top to bottom.
*/
export const sectionRows = (section: Section): readonly PanelRow[] =>
  section === 'arp'
    ? ARP_ROWS
    : sectionParams(section).map((param) => ({
        kind: 'patch',
        key: param.key,
        label: param.label,
      }))

/**
A section's name as the panel heads it.
*/
export const sectionTitle = (section: Section): string =>
  section === 'arp' ? 'arpeggiator' : section

export const arpText = (arp: ArpSettings, key: ArpKey): string => {
  switch (key) {
    case 'mode':
    case 'rate': {
      return arp[key]
    }

    case 'octaves': {
      return String(arp.octaves)
    }

    case 'gate': {
      return arp.gate >= 1 ? 'tied' : `${Math.round(arp.gate * 100)}%`
    }

    case 'hold': {
      return arp.hold ? 'on' : 'off'
    }
  }
}

/**
What a row shows.
*/
export const rowText = (
  row: PanelRow,
  patch: Patch,
  arp: ArpSettings
): string =>
  row.kind === 'patch' ? paramText(patch, row.key) : arpText(arp, row.key)

const step = <T>(choices: readonly T[], value: T, steps: number): T => {
  const at = choices.indexOf(value)
  const next =
    (((at + Math.sign(steps)) % choices.length) + choices.length) %
    choices.length
  return choices[next]!
}

/**
The arpeggiator's settings with one moved by `steps` presses, `big` for the
Shift step.
*/
export const nudgeArp = (
  arp: ArpSettings,
  key: ArpKey,
  steps: number,
  big = false
): ArpSettings => {
  switch (key) {
    case 'mode': {
      return { ...arp, mode: step(ARP_MODES, arp.mode, steps) }
    }

    case 'rate': {
      return { ...arp, rate: step(ARP_RATES, arp.rate, steps) }
    }

    case 'octaves': {
      return {
        ...arp,
        octaves: Math.min(4, Math.max(1, arp.octaves + Math.sign(steps))),
      }
    }

    case 'gate': {
      const size = big ? 0.25 : 0.05
      const gate = Math.round((arp.gate + steps * size) * 100) / 100
      return { ...arp, gate: Math.min(1, Math.max(0.05, gate)) }
    }

    case 'hold': {
      return { ...arp, hold: !arp.hold }
    }
  }
}

/**
The patch or the arpeggiator with `row` moved.
*/
export const nudgeRow = (
  row: PanelRow,
  { patch, arp }: { patch: Patch; arp: ArpSettings },
  steps: number,
  big = false
): { patch: Patch; arp: ArpSettings } =>
  row.kind === 'patch'
    ? { patch: nudgePatch(patch, row.key, steps, big), arp }
    : { patch, arp: nudgeArp(arp, row.key, steps, big) }
