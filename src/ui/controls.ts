import { KeyTracker, type InputMode } from '@gfargo/tsoundkit/key-tracker'
import {
  normalizeKey,
  splitKeys,
  type KeyName,
  type KeyPress,
} from '@gfargo/tsoundkit/keys'
import { tooSmallAllows } from '@gfargo/tsoundkit/too-small'
import { fileReason } from '@gfargo/tsoundkit/text'
import type { Key } from 'ink'
import {
  APP_CHARS,
  KEY_OFFSETS,
  KEYS,
  OCTAVE_KEYS,
  sharedAction,
  type SynthAction,
  EDIT_KEY,
} from '../keys.js'
import type { AskKey, SynthMachine } from '../machine.js'

type Press = KeyPress<KeyName | 'delete'>

export type ControlsState = {
  readonly showHelp: boolean
  readonly keyRelease: InputMode
}

export type ControlsOptions = {
  readonly machine: SynthMachine
  /**
  Write the loop as WAV and MIDI; returns a message, at once or when the
  files are written.
  */
  readonly onExport?: () => string | Promise<string>
  readonly onQuit?: () => void
  readonly onSuspend?: () => void
}

/**
Keys that may repeat while held: the arrows sweep a setting, and the tempo
keys run up or down.
*/
const REPEATS = new Set<SynthAction>(['tempoDown', 'tempoUp'])

const isEditKey = (press: Press): boolean =>
  press.ctrl && !press.meta && press.char === EDIT_KEY

/**
Keys that act once however long they are held while notes are edited.
*/
const ONCE_WHILE_EDITING: ReadonlySet<string> = new Set([
  'delete',
  'backspace',
  'escape',
  'return',
  'tab',
  'i',
])

/**
Turns key presses into what tSynth does. Note keys go through a key
tracker, so a held key holds its note where the terminal reports key
releases and is estimated where it doesn't.
*/
export class Controls {
  private state: ControlsState
  private readonly listeners = new Set<() => void>()
  private readonly tracker: KeyTracker
  /**
  Whether Shift was down when each note key went down.
  */
  private readonly loud = new Map<string, boolean>()
  private exporting = false

  constructor(private readonly options: ControlsOptions) {
    const { loud } = this
    this.tracker = new KeyTracker({
      onDown(char) {
        options.machine.keyDown(char, loud.get(char) ?? false)
      },
      onUp(char) {
        options.machine.keyUp(char)
      },
    })
    this.state = { showHelp: false, keyRelease: this.tracker.mode }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getState = (): ControlsState => this.state

  dispose(): void {
    this.tracker.releaseAll()
    this.tracker.dispose()
    this.listeners.clear()
  }

  /**
  Ink's `useInput` arguments. Keys that reached the app in one read, as a
  chord or while a frame was drawing, are taken one at a time.
  */
  handleInput(
    input: string,
    key: Key,
    { tooSmall = false }: { tooSmall?: boolean } = {}
  ): void {
    for (const [each, flags] of splitKeys(input, key)) {
      // On the too-small screen only Ctrl+C, Ctrl+Z, Esc and releases act:
      // the rest would change what can't be seen.
      if (tooSmall && !tooSmallAllows(each, flags, KEYS)) {
        continue
      }

      this.handle(normalizeKey(each, flags, { keepDelete: true }))
    }
  }

  /**
  One key press, repeat or release.
  */
  handle(press: Press): void {
    const { machine } = this.options
    // Every key first, notes and arrows too: any key but the one a "press
    // again" question waits for forgets the question.
    machine.hearKey(askKeyOf(press), press.type)
    if (isEditKey(press)) {
      if (
        (press.type === undefined || press.type === 'press') &&
        !this.state.showHelp
      ) {
        machine.editNotes()
      }

      return
    }

    if (this.editKey(press)) {
      return
    }

    const isNote =
      !press.ctrl &&
      !press.meta &&
      press.name === undefined &&
      KEY_OFFSETS[press.char] !== undefined
    // A key's release always reaches the tracker, so a note held while the
    // help opens still ends when the key is let go.
    if (isNote && (press.type === 'release' || !this.state.showHelp)) {
      if (press.type !== 'release' && press.type !== 'repeat') {
        this.loud.set(press.char, press.shift)
      }

      this.tracker.handle(press.char, press.type)
      this.syncMode()
      return
    }

    if (press.type === 'release') {
      return
    }

    if (press.type === undefined) {
      this.tracker.noteLegacyInput()
      this.syncMode()
    }

    const repeat = press.type === 'repeat'
    const shared = sharedAction(press)
    if (this.state.showHelp) {
      if (shared === 'help' || shared === 'silence') {
        this.set({ showHelp: false })
      } else if (shared === 'suspend' || shared === 'quit') {
        this.shared(shared, press)
      }

      return
    }

    if (this.arrow(press)) {
      return
    }

    if (repeat && (shared === undefined || !REPEATS.has(shared))) {
      return
    }

    if (shared !== undefined) {
      this.shared(shared, press)
      return
    }

    this.appKey(press)
  }

  /**
  While the loop's notes are edited, the keys that do that come before what
  they do otherwise. A held key repeats what it does, except taking notes out,
  copying and picking all.
  */
  private editKey(press: Press): boolean {
    const { machine } = this.options
    if (
      !machine.editor.active ||
      this.state.showHelp ||
      press.type === 'release' ||
      press.ctrl ||
      press.meta
    ) {
      return false
    }

    if (
      press.type === 'repeat' &&
      ONCE_WHILE_EDITING.has(press.name ?? press.char)
    ) {
      return true
    }

    return machine.editKey(press)
  }

  /**
  The panel's keys: Tab moves between sections, ↑ ↓ pick a row and ← →
  change it. They act on every press and repeat, so holding sweeps.
  */
  private arrow(press: Press): boolean {
    const { machine } = this.options
    switch (press.name) {
      case 'tab': {
        if (press.type !== 'repeat') {
          machine.nextSection(press.shift ? -1 : 1)
        }

        return true
      }

      case 'up':
      case 'down': {
        machine.moveRow(press.name === 'up' ? -1 : 1)
        return true
      }

      case 'left':
      case 'right': {
        machine.nudge(press.name === 'right' ? 1 : -1, press.shift)
        return true
      }

      case 'backspace':
      case 'delete':
      case 'escape':
      case 'return':
      case 'space':
      case undefined: {
        return false
      }
    }
  }

  private appKey(press: Press): void {
    const { machine } = this.options
    if (press.ctrl || press.meta) {
      return
    }

    if (/^[1-4]$/v.test(press.char)) {
      const slot = Number(press.char) - 1
      if (press.shift) {
        machine.keepInSlot(slot, press.type)
      } else {
        machine.loadSlot(slot)
      }

      return
    }

    // Z X take Shift too, as they always have; Shift+[ ] stay free.
    const octave = OCTAVE_KEYS[press.char]
    if (octave !== undefined && (!press.shift || /^[xz]$/v.test(press.char))) {
      machine.octave(octave)
      return
    }

    switch (press.char) {
      case APP_CHARS.chord: {
        machine.nextChord(press.shift ? -1 : 1)
        break
      }

      case APP_CHARS.arp: {
        machine.toggleArp()
        break
      }

      case APP_CHARS.hold: {
        machine.toggleHold()
        break
      }

      case APP_CHARS.patch: {
        machine.nextPatch(press.shift ? -1 : 1)
        break
      }

      case APP_CHARS.previousLoop: {
        machine.stepLoop(-1)
        break
      }

      case APP_CHARS.nextLoop: {
        if (press.shift) {
          machine.copyLoop()
        } else {
          machine.stepLoop(1)
        }

        break
      }

      case APP_CHARS.capture: {
        machine.capture()
        break
      }

      case APP_CHARS.editNotes: {
        if (press.shift) {
          machine.doubleLoop()
        } else {
          machine.editNotes()
        }

        break
      }

      case APP_CHARS.mute: {
        machine.toggleMute()
        break
      }

      default: {
        break
      }
    }
  }

  private shared(action: SynthAction, press: Press): void {
    const { machine } = this.options
    switch (action) {
      case 'record': {
        machine.record()
        break
      }

      case 'playStop': {
        machine.playStop()
        break
      }

      case 'takeBackNote': {
        machine.takeBackNote()
        break
      }

      case 'takeBackLayer': {
        machine.takeBackLayer()
        break
      }

      case 'bringBack': {
        if (machine.editor.active) {
          machine.editKey({ char: 'y' })
          break
        }

        machine.bringBack()
        break
      }

      case 'clear': {
        machine.clear(press.type)
        break
      }

      case 'tempoDown': {
        machine.tempo(press.shift ? -5 : -1)
        break
      }

      case 'tempoUp': {
        machine.tempo(press.shift ? 5 : 1)
        break
      }

      case 'tapTempo': {
        machine.tap()
        break
      }

      case 'click': {
        machine.toggleClick()
        break
      }

      case 'quantize': {
        machine.cycleQuantize()
        break
      }

      case 'snapLoop': {
        machine.snapLoop()
        break
      }

      case 'exportMidi': {
        this.export()
        break
      }

      case 'help': {
        this.set({ showHelp: true })
        break
      }

      case 'silence': {
        this.tracker.releaseAll()
        machine.silence()
        break
      }

      case 'suspend': {
        // A MIDI keyboard's notes too: nothing can end them meanwhile.
        this.tracker.releaseAll()
        machine.releaseKeys()
        this.options.onSuspend?.()
        break
      }

      case 'quit': {
        this.tracker.releaseAll()
        this.options.onQuit?.()
        break
      }
    }
  }

  private export(): void {
    const { machine, onExport } = this.options
    if (onExport === undefined) {
      machine.say('Export is only in the full app')
      return
    }

    if (this.exporting) {
      machine.say('Still exporting…')
      return
    }

    machine.messages.resolve('export')
    let result: string | Promise<string>
    try {
      result = onExport()
    } catch (error) {
      machine.problem(`Couldn't export: ${fileReason(error)}`, 'export')
      return
    }

    if (typeof result === 'string') {
      machine.say(result)
      return
    }

    this.exporting = true
    machine.say('Exporting…')
    result
      .then((message) => {
        machine.say(message)
      })
      .catch((error: unknown) => {
        machine.problem(
          `Couldn't export: ${error instanceof Error ? error.message : String(error)}`,
          'export'
        )
      })
      .finally(() => {
        this.exporting = false
      })
  }

  private syncMode(): void {
    if (this.tracker.mode !== this.state.keyRelease) {
      this.set({ keyRelease: this.tracker.mode })
    }
  }

  private set(change: Partial<ControlsState>): void {
    this.state = { ...this.state, ...change }
    for (const listener of this.listeners) {
      listener()
    }
  }
}

/**
The "press again" question a key asks, if it asks one: \ asks to clear the
loop, Shift+1 to Shift+4 to keep the patch in that slot.
*/
export const askKeyOf = (press: Press): AskKey | undefined => {
  if (press.ctrl || press.meta || press.name !== undefined) {
    return undefined
  }

  if (sharedAction(press) === 'clear') {
    return 'clear'
  }

  return press.shift && /^[1-4]$/v.test(press.char)
    ? `keep${Number(press.char) - 1}`
    : undefined
}
