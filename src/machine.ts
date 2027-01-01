import { playKey } from '@gfargo/tsoundkit/scales'
import { CHORD_SHAPES, chordName, chordNotes } from '@gfargo/tsoundkit/chords'
import type { KeptLoop } from '@gfargo/tsoundkit/loop-file'
import {
  type LoopNote,
  Looper,
  type HeldNote,
  type LooperState,
  SNAP_GRID,
} from '@gfargo/tsoundkit/looper'
import type { Quantize } from '@gfargo/tsoundkit/quantize'
import {
  capturedText,
  copyLoopNow,
  doubledAgainText,
  doubleLoopNow,
  undoubledText,
  pickedLoopText,
} from '@gfargo/tsoundkit/loop-text'
import {
  paramText,
  PATCHES,
  patchParam,
  samePatch,
  type Patch,
} from '@gfargo/tsoundkit/patches'
import type { ArpSettings } from '@gfargo/tsoundkit/arp'
import {
  ConfirmTwice,
  type ConfirmTwiceOptions,
} from '@gfargo/tsoundkit/confirm'
import { noteName } from '@gfargo/tsoundkit/instrument'
import type { JamButton } from '@gfargo/tsoundkit/jam'
import type { KeyEventType } from '@gfargo/tsoundkit/key-tracker'
import { MessageBoard } from '@gfargo/tsoundkit/messages'
import type { MidiInputEvent } from '@gfargo/tsoundkit/midi-input'
import { clearedMessage, unclearedMessage } from '@gfargo/tsoundkit/undo'
import { actionKeyLabel } from '@gfargo/tsoundkit/keymap'
import { NoteEditor, type NoteEditKey } from '@gfargo/tsoundkit/note-edit'
import { KEYS, midiForKey } from './keys.js'
import { BEND_RANGE, knobTurn, type KnobTurn } from './midi.js'
import type { SynthEngine } from './engine.js'
import { sectionRows, SECTIONS, nudgeRow, type Section } from './panel.js'
import {
  MAX_OCTAVE,
  MIN_OCTAVE,
  SLOT_COUNT,
  type PatchSource,
  type SynthState,
} from './state.js'

/**
How hard a key plays, as MIDI velocity: plain, and with Shift.
*/
export const PLAIN_VELOCITY = 80
export const LOUD_VELOCITY = 112

/**
How long a note picked while editing sounds, in seconds.
*/
const HEAR_SECONDS = 0.35

/**
The MIDI controller number of the mod wheel.
*/
/**
How many loops there are.
*/
const LOOPS = 4

const MOD_WHEEL = 1
/**
The LFO pitch knob the mod wheel reaches at the top: a semitone of vibrato.
*/
const MOD_WHEEL_DEPTH = Math.sqrt(1 / 12)

/**
What the machine needs of the sound output.
*/
export type MachineOutput = {
  /**
  The engine frame a key pressed now starts at.
  */
  playFrame(): number
}

export type SynthMachineOptions = {
  engine: SynthEngine
  output: MachineOutput
  state: SynthState
  /**
  How many recorded notes Backspace can take back.
  */
  undo?: number
  tempo?: number
  /**
  The loop kept from last time, to open.
  */
  loop?: KeptLoop
  /**
  Start on an empty loop, with `loop` and those kept with it in their places.
  */
  readonly fresh?: boolean
  /**
  Told of every change worth saving.
  */
  onStateChange?: (state: SynthState) => void
  /**
  Where messages go; a board of its own by default.
  */
  messages?: MessageBoard
  /**
  For tests: the clock of the "press again" questions.
  */
  confirm?: ConfirmTwiceOptions
}

/**
The question a key asks before it acts, by the key: \ to clear, Shift+1
to keep in slot 1, and so on.
*/
export type AskKey = 'clear' | `keep${number}`

/**
A key held down, a letter or a MIDI keyboard's: the note it is, how hard it
was struck (1 to 127), the notes it started and their recordings.
*/
type HeldKey = {
  root: number
  velocity: number
  notes: number[]
  handles: Array<HeldNote | undefined>
  /**
  Let go of, and held only by the MIDI keyboard's sustain pedal.
  */
  pedalled: boolean
  /**
  The engine frame its notes start at, unless the arpeggiator plays them.
  */
  frame?: number
}

/**
How many notes, said in a message: 1 note, 3 notes.
*/
const notesText = (count: number): string =>
  count === 1 ? '1 note' : `${count} notes`

const wrap = (value: number, size: number): number =>
  ((value % size) + size) % size

/**
Everything tSynth does, apart from drawing it: the keys, the patch and the
panel, the arpeggiator and chords, the kept patches and the looper.
*/
export class SynthMachine {
  readonly engine: SynthEngine
  readonly looper: Looper
  /**
  Edits the loop's notes one at a time.
  */
  readonly editor: NoteEditor
  /**
  The panel's section and the row picked in each.
  */
  section: Section = 'oscillators'
  private readonly rows = new Map<Section, number>()
  private stateValue: SynthState
  private readonly output: MachineOutput
  private readonly listeners = new Set<() => void>()
  /**
  The keys held, by letter, or by the `key` of a MIDI keyboard's event.
  */
  private readonly held = new Map<string, HeldKey>()
  /**
  Whether a MIDI keyboard's sustain pedal is down.
  */
  private pedalDown = false
  /**
  How far up the mod wheel is, 0 to 1.
  */
  private modWheel = 0
  /**
  The other app in the jam that the MIDI controller plays now, if one does.
  */
  playing: string | undefined
  private readonly onStateChange: ((state: SynthState) => void) | undefined
  /**
  What tSynth says: notices that fade, and problems that stay until Esc.
  */
  readonly messages: MessageBoard
  /**
  "Press again": clearing the loop, and keeping a patch over a slot.
  */
  private readonly confirm: ConfirmTwice
  /**
  The edited patch V or a number key switched away from, which Ctrl+Y
  brings back, until the loop has something taken back of its own.
  */
  private lost: { patch: Patch; source: PatchSource | undefined } | undefined
  /**
  While recording with the arpeggiator holding notes no key holds, the tick
  its first note went in at: one pass of it goes into the loop, and then
  the loop plays it.
  */
  private latchedFrom: number | undefined
  private readonly stopListening: () => void
  private lastLooperState: LooperState

  constructor({
    engine,
    output,
    state,
    undo,
    tempo,
    loop,
    fresh = false,
    onStateChange,
    messages,
    confirm,
  }: SynthMachineOptions) {
    this.messages = messages ?? new MessageBoard()
    this.confirm = new ConfirmTwice({
      ...confirm,
      onCancel: ({ message }) => {
        // The question lapsed: take it down rather than leave it to fade.
        if (this.messages.current()?.text === message) {
          this.messages.clearNotice()
        }
      },
    })
    this.engine = engine
    this.output = output
    this.stateValue = state
    this.onStateChange = onStateChange
    engine.patch = state.patch
    engine.setArpSettings(state.arp)
    engine.setArp(state.arpOn)
    this.looper = new Looper(engine, { tempo, undoNotes: undo, loops: LOOPS })
    if (loop && fresh) {
      this.looper.openBeside(loop)
    } else if (loop) {
      this.looper.open(loop)
    }

    this.lastLooperState = this.looper.state
    const { looper } = this
    this.editor = new NoteEditor(looper, {
      lowest: 0,
      highest: 127,
      label: noteName,
      hear: (note) => {
        this.hearNote(note)
      },
    })
    engine.arpClock = {
      tempo: () => looper.tempo,
      beatFrame: (frame) =>
        looper.running
          ? looper.frameAt(0)
          : looper.grid?.nearest(frame, 'beat'),
    }
    engine.onArpNote = ({ midi, velocity, on, off }) => {
      // Notes played unheard stay out of the loop, as in tPiano.
      if (engine.muted || (looper.state !== 'armed' && !looper.recordingNow)) {
        this.latchedFrom = undefined
        if (!engine.muted) {
          // Only remembered, for a capture.
          const heard = looper.noteStart(midi, Math.round(velocity * 127), on)
          looper.noteEnd(heard, off)
        }

        return true
      }

      if (!this.latchedPassDone(on)) {
        const handle = looper.noteStart(midi, Math.round(velocity * 127), on)
        looper.noteEnd(handle, off)
        return true
      }

      // A whole pass of the held arpeggio is in the loop: the loop plays it
      // from here, rather than the arpeggiator layering it again each pass.
      this.latchedFrom = undefined
      engine.arp.clear()
      this.say(
        'The held arpeggio is in the loop: it plays from there now (R or a key starts a new one)'
      )
      return false
    }

    engine.recording = () => looper.recordingNow
    this.stopListening = looper.listen(() => {
      if (looper.running !== isRunning(this.lastLooperState)) {
        // Starting or stopping the loop moves the arpeggiator onto its grid.
        engine.realignArp()
      }

      this.lastLooperState = looper.state
      this.changed()
    })
  }

  get state(): SynthState {
    return this.stateValue
  }

  get patch(): Patch {
    return this.stateValue.patch
  }

  get arp(): ArpSettings {
    return this.stateValue.arp
  }

  /**
  Whether the patch has been changed since it was picked.
  */
  get edited(): boolean {
    const origin = this.originPatch
    return origin === undefined || !samePatch(origin, this.patch)
  }

  /**
  The patch it was picked from, as it is now.
  */
  get originPatch(): Patch | undefined {
    const { source, slots } = this.stateValue
    if (source === undefined) {
      return undefined
    }

    return source.kind === 'factory'
      ? PATCHES[source.index]
      : slots[source.index]
  }

  get chordShape() {
    const { chord } = this.stateValue
    return CHORD_SHAPES.find((shape) => shape.name === chord)
  }

  /**
  The notes sounding now, low to high.
  */
  get sounding(): number[] {
    return this.engine.notes
  }

  /**
  The notes the keys are holding (or the arpeggiator has latched), low to
  high.
  */
  get heldNotes(): number[] {
    if (this.engine.arpeggiating) {
      return [...this.engine.arp.notes].toSorted((a, b) => a - b)
    }

    // One voice plays the newest key's top note: only that one lights.
    if (this.mono) {
      let newest: HeldKey | undefined
      for (const key of this.held.values()) {
        newest = key
      }

      return newest === undefined ? [] : [Math.max(...newest.notes)]
    }

    const notes: number[] = []
    for (const key of this.held.values()) {
      notes.push(...key.notes)
    }

    // The same note can be held on both keyboards.
    return [...new Set(notes)].toSorted((a, b) => a - b)
  }

  /**
  Whether the patch plays one note at a time (mono or legato).
  */
  get mono(): boolean {
    return this.patch.voiceMode !== 'poly'
  }

  /**
  What to say when a chord shape meets a patch of one voice, or nothing.
  */
  private get chordWarning(): string | undefined {
    return this.mono && this.stateValue.chord !== undefined
      ? `${this.patch.name} plays one note at a time: chords play their top note`
      : undefined
  }

  /**
  The chord the held notes make, if they make one.
  */
  get chord(): string | undefined {
    const notes = this.heldNotes
    return notes.length > 1 ? chordName(notes) : undefined
  }

  /**
  Whether M has turned the sound off.
  */
  get muted(): boolean {
    return this.engine.muted
  }

  /**
  The message line's text now.
  */
  get message(): string | undefined {
    return this.messages.current()?.text
  }

  listen(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /**
  Say what just happened, for a few seconds. Playing doesn't wipe it.
  */
  say(message: string): void {
    this.messages.notice(message)
  }

  /**
  Say what's wrong until Esc, or until `resolve(id)`.
  */
  problem(message: string, id?: string, short?: string): void {
    this.messages.problem(message, { id, short })
  }

  // Playing

  keyDown(char: string, loud = false): boolean {
    const root = midiForKey(char, this.stateValue.octave)
    if (root === undefined || this.held.has(char)) {
      return root !== undefined
    }

    this.press(char, root, loud ? LOUD_VELOCITY : PLAIN_VELOCITY)
    return true
  }

  keyUp(char: string): void {
    this.release(char)
  }

  /**
  What a MIDI keyboard does. Its notes play as the letters do, chord shape,
  arpeggiator and loop included, but at their own pitch, whatever octave the
  letters are on, and as hard as they are struck. Its sustain pedal holds
  its own notes, its pitch wheel bends, its mod wheel adds vibrato, and its
  knobs turn the patch. Its buttons go to `pressButton`.
  */
  hearMidi(event: MidiInputEvent): void {
    switch (event.type) {
      case 'noteOn': {
        // As any key does, it forgets a "press again" question.
        this.hearKey(undefined)
        // Struck again while the pedal holds it: it starts afresh.
        this.release(event.key)
        this.press(event.key, event.note, event.velocity)
        break
      }

      case 'noteOff': {
        const key = this.held.get(event.key)
        if (key !== undefined && this.pedalDown) {
          key.pedalled = true
        } else {
          this.release(event.key)
        }

        break
      }

      case 'pedal': {
        this.pedalDown = event.down
        if (!event.down) {
          this.releasePedalled()
        }

        break
      }

      case 'control': {
        if (event.controller === MOD_WHEEL && event.control?.kind !== 'knob') {
          this.setModWheel(event.value / 127)
          break
        }

        const turn = knobTurn(event)
        if (turn !== undefined) {
          this.turnKnob(turn)
        }

        break
      }

      case 'pitchBend': {
        this.engine.bend = event.value * BEND_RANGE
        break
      }
    }
  }

  /**
  Let go of every key, as if they had all come up, and of a MIDI keyboard's
  pedal and wheels.
  */
  releaseKeys(): void {
    this.pedalDown = false
    this.engine.bend = 0
    this.setModWheel(0)
    // Each release deletes the key it lets go of, which a map's iterator
    // allows.
    for (const id of this.held.keys()) {
      this.release(id)
    }
  }

  /**
  A MIDI device was unplugged. Its notes and pedal are let go of by their
  own events, but nothing says where its wheels went.
  */
  midiGone(): void {
    this.engine.bend = 0
    this.setModWheel(0)
  }

  /**
  A button on a MIDI controller: it does what the key for it does, but Play
  only plays and Stop only stops.
  */
  pressButton(button: JamButton): void {
    this.hearKey(undefined)
    const { looper } = this
    switch (button) {
      case 'play': {
        if (!looper.running) {
          looper.play()
        }

        break
      }

      case 'stop': {
        this.stop()
        break
      }

      case 'restart': {
        this.stop()
        looper.play()
        break
      }

      case 'record': {
        // The first take ends here. The key goes on overdubbing, but someone
        // at the controller may be about to play over the loop.
        if (looper.state === 'first') {
          looper.closeTake()
          this.say('Loop closed: Record adds to it')
        } else {
          this.record()
        }

        break
      }

      case 'loop': {
        if (!looper.closeTake()) {
          this.say(
            looper.state === 'armed'
              ? 'Play a note to start recording'
              : 'No loop yet: Record starts one'
          )
        }

        break
      }

      case 'click': {
        this.toggleClick()
        break
      }

      case 'quantize': {
        this.pressQuantize()
        break
      }

      case 'undo': {
        this.pressUndo()
        break
      }

      case 'mute': {
        this.toggleMute()
        break
      }

      case 'previous': {
        this.nextPatch(-1)
        break
      }

      case 'next': {
        this.nextPatch(1)
        break
      }

      case 'capture': {
        this.capture()
        break
      }

      case 'previousTrack': {
        this.stepLoop(-1)
        break
      }

      case 'nextTrack': {
        this.stepLoop(1)
        break
      }
    }
  }

  /**
  Stop the loop if it runs, keeping what was being recorded.
  */
  stop(): void {
    if (this.looper.running) {
      this.looper.stopKeepingTake()
    }
  }

  /**
  In a jam, `app` is the one the MIDI controller plays now.
  */
  setPlaying(app: string, active: boolean): void {
    this.playing = active ? undefined : app
    this.changed()
  }

  octave(steps: number): void {
    const octave = Math.min(
      MAX_OCTAVE,
      Math.max(MIN_OCTAVE, this.stateValue.octave + steps)
    )
    if (octave === this.stateValue.octave) {
      this.say(
        steps < 0
          ? 'The keys are as low as they go'
          : 'The keys are as high as they go'
      )
      return
    }

    this.update({ octave })
    this.say(`Keys play from C${octave}`)
  }

  /**
  Move to the next chord shape (or back), through one note at a time.
  */
  nextChord(steps: number): void {
    const names = [undefined, ...CHORD_SHAPES.map((shape) => shape.name)]
    const at = names.indexOf(this.stateValue.chord)
    const chord = names[wrap(at + steps, names.length)]
    this.update({ chord })
    this.say(
      chord === undefined
        ? 'Chords off: one note a key'
        : (this.chordWarning ??
            `Chord shape: ${chord} (C for the next, Shift+C back)`)
    )
  }

  toggleArp(): void {
    const arpOn = !this.engine.arpeggiating
    // Keys held now carry over: their notes move to the arpeggiator, or
    // back to playing straight.
    const keys = new Map(this.held)
    for (const id of keys.keys()) {
      this.release(id)
    }

    this.engine.setArp(arpOn)
    this.update({ arpOn })
    for (const [id, { root, velocity, pedalled }] of keys) {
      this.press(id, root, velocity, pedalled)
    }

    this.say(
      arpOn
        ? `Arpeggiator on: ${this.arp.mode}, ${this.arp.rate}`
        : 'Arpeggiator off'
    )
  }

  toggleHold(): void {
    this.latchedFrom = undefined
    const hold = !this.arp.hold
    this.setArp({ ...this.arp, hold })
    this.say(
      hold ? 'Hold on: the arpeggio keeps going after you let go' : 'Hold off'
    )
  }

  // The panel

  get sections(): readonly Section[] {
    return SECTIONS
  }

  /**
  The row picked in `section`.
  */
  rowIndex(section: Section = this.section): number {
    return this.rows.get(section) ?? 0
  }

  get row() {
    return sectionRows(this.section)[this.rowIndex()]!
  }

  nextSection(steps: number): void {
    const at = SECTIONS.indexOf(this.section)
    this.section = SECTIONS[wrap(at + steps, SECTIONS.length)]!
    this.changed()
  }

  moveRow(steps: number): void {
    const rows = sectionRows(this.section)
    this.rows.set(this.section, wrap(this.rowIndex() + steps, rows.length))
    this.changed()
  }

  /**
  Turn the picked setting by `steps`, `big` for the Shift step.
  */
  nudge(steps: number, big = false): void {
    const { patch, arp } = nudgeRow(
      this.row,
      { patch: this.patch, arp: this.arp },
      steps,
      big
    )
    if (patch !== this.patch) {
      this.setPatch(patch, this.stateValue.source)
    }

    if (arp !== this.arp) {
      this.setArp(arp)
    }
  }

  // Patches

  /**
  Play the next factory patch (or the one before).
  */
  nextPatch(steps: number): void {
    const { source } = this.stateValue
    const at = source?.kind === 'factory' ? source.index : steps > 0 ? -1 : 0
    const index = wrap(at + steps, PATCHES.length)
    this.switchPatch(
      { ...PATCHES[index]! },
      { kind: 'factory', index },
      `${PATCHES[index]!.name} (${index + 1} of ${PATCHES.length})`
    )
  }

  /**
  Play the patch kept in `slot`.
  */
  loadSlot(slot: number): void {
    const patch = this.stateValue.slots[slot]
    if (!patch) {
      this.say(
        `Slot ${slot + 1} is empty: Shift+${slot + 1} keeps this patch there`
      )
      return
    }

    this.switchPatch(
      { ...patch },
      { kind: 'slot', index: slot },
      `Slot ${slot + 1}: ${patch.name}`
    )
  }

  /**
  Play `patch` at once. An edited patch switched away from is kept for
  Ctrl+Y, and the message says so.
  */
  private switchPatch(patch: Patch, source: PatchSource, said: string): void {
    const replaced = this.edited
      ? { patch: this.patch, source: this.stateValue.source }
      : undefined
    if (replaced !== undefined) {
      this.lost = replaced
    }

    this.setPatch(patch, source)
    const parts = [said]
    if (replaced !== undefined) {
      parts.push(
        `replaced your edited ${replaced.patch.name}*; ${actionKeyLabel(KEYS, 'bringBack', { first: true })} brings it back`
      )
    }

    const warning = this.chordWarning
    if (warning !== undefined) {
      parts.push(warning)
    }

    this.say(parts.join(' · '))
  }

  /**
  Keep the patch in `slot`. The first press asks; a second keeps it, within
  a few seconds and with no other key between.
  */
  keepInSlot(slot: number, type?: KeyEventType): void {
    if (slot < 0 || slot >= SLOT_COUNT) {
      return
    }

    const there = this.stateValue.slots[slot]
    const question = there
      ? `Shift+${slot + 1} again to keep this patch in slot ${slot + 1}, over ${there.name}`
      : `Shift+${slot + 1} again to keep this patch in slot ${slot + 1}`
    const asked = this.confirm.ask(
      `keep${slot}`,
      question,
      () => {
        const slots = [...this.stateValue.slots]
        slots[slot] = { ...this.patch }
        this.update({ slots, source: { kind: 'slot', index: slot } })
        this.say(`Kept ${this.patch.name} in slot ${slot + 1}`)
      },
      type
    )
    if (asked === 'asked') {
      this.say(question)
    }
  }

  private bringBackPatch(lost: {
    patch: Patch
    source: PatchSource | undefined
  }): void {
    // Ctrl+Y again swaps back, if the patch it replaces was edited too.
    this.lost = this.edited
      ? { patch: this.patch, source: this.stateValue.source }
      : undefined
    this.setPatch(lost.patch, lost.source)
    const warning = this.chordWarning
    this.say(
      [`Brought back your edited ${lost.patch.name}*`, warning]
        .filter(Boolean)
        .join(' · ')
    )
  }

  // The loop

  record(): void {
    this.looper.record()
  }

  playStop(): void {
    this.looper.playStop()
  }

  takeBackNote(): void {
    this.lost = undefined
    const undone = this.looper.undoNote()
    const { result } = undone
    if (undone.result === 'unsnapped') {
      this.say(`Put ${notesText(undone.moved)} back where you played them`)
      return
    }

    if (undone.result === 'undoubled') {
      this.say(undoubledText(undone.bars))
      return
    }

    if (undone.result === 'uncleared') {
      this.say(unclearedMessage('the loop'))
      return
    }

    if (undone.result === 'unedited' || undone.result === 'unremoved') {
      this.say(
        undone.result === 'unedited'
          ? `Put ${noteName(undone.note.midi)} back as it was`
          : `Brought back ${noteName(undone.note.midi)}`
      )
      return
    }

    this.say(
      result === 'undone'
        ? 'Took back the last note'
        : result === 'used-up'
          ? 'No more notes to take back one at a time: Shift+Backspace takes a layer'
          : 'Nothing to take back'
    )
  }

  takeBackLayer(): void {
    this.lost = undefined
    // A clear is taken back whole, as it is all the layers.
    if (this.looper.canTakeBackClear) {
      this.takeBackNote()
      return
    }

    this.say(
      this.looper.undoLayer()
        ? 'Took back the last layer'
        : 'Nothing to take back'
    )
  }

  /**
  Bring back the edited patch V or a number key just switched away from;
  otherwise the note, layer or clear taken back last, newest first, until a
  new note is recorded.
  */
  bringBack(): void {
    if (this.lost !== undefined) {
      this.bringBackPatch(this.lost)
      return
    }

    const back = this.looper.bringBack()
    if (back.result === 'doubled') {
      this.say(doubledAgainText(back.bars))
      return
    }

    if (back.result === 'cleared') {
      this.say(clearedMessage('the loop'))
      return
    }

    if (back.result === 'edited' || back.result === 'removed') {
      this.say(
        back.result === 'edited'
          ? `Changed ${noteName(back.note.midi)} again`
          : `Removed ${noteName(back.note.midi)} again`
      )
      return
    }

    this.say(
      back.result === 'note'
        ? `Brought back ${noteName(back.note.midi)}`
        : back.result === 'layer'
          ? 'Brought back a layer'
          : back.result === 'snapped'
            ? `Snapped ${notesText(back.moved)} again`
            : 'Nothing to bring back'
    )
  }

  /**
  Clear the loop: the first press asks, a second clears, within a few
  seconds and with no other key between.
  */
  clear(type?: KeyEventType): void {
    if (!this.looper.hasLoop && this.looper.state === 'stopped') {
      this.confirm.cancel()
      this.say('There is no loop to clear')
      return
    }

    const asked = this.confirm.ask(
      'clear',
      'Press \\ again to clear the loop',
      () => {
        this.clearNow()
      },
      type
    )
    if (asked === 'asked') {
      this.say('Press \\ again to clear the loop')
    }
  }

  /**
  Undo was held on a controller: clear the loop. Holding it is the asking.
  */
  clearHeld(): void {
    this.hearKey(undefined)
    if (this.looper.hasLoop || this.looper.state !== 'stopped') {
      this.clearNow()
    } else {
      this.say('There is no loop to clear')
    }
  }

  /**
  Go to the loop before or after this one.
  */
  stepLoop(steps: number): void {
    const { looper } = this
    const from = looper.nextLoop ?? looper.loopIndex
    this.lost = undefined
    this.say(pickedLoopText(looper, looper.pickLoop(from + steps)))
  }

  /**
  Copy the loop into the next empty one, and go on with the copy.
  */
  copyLoop(): void {
    this.hearKey(undefined)
    this.lost = undefined
    this.say(copyLoopNow(this.looper))
  }

  /**
  Make the loop twice as long. `undo` is what takes it back.
  */
  doubleLoop(undo?: string): void {
    this.hearKey(undefined)
    this.lost = undefined
    this.say(doubleLoopNow(this.looper, undo))
  }

  /**
  Make what was just played part of the loop, though nothing was recording.
  */
  capture(): void {
    this.lost = undefined
    this.say(capturedText(this.looper.capture()))
  }

  /**
  Start editing the loop's notes, or stop.
  */
  editNotes(): void {
    this.lost = undefined
    this.say(this.editor.toggle())
    this.changed()
  }

  /**
  A key while notes are edited. Whether the editor took it.
  */
  editKey(key: NoteEditKey): boolean {
    const result = this.editor.press(key)
    if (result === 'other') {
      return false
    }

    if (result.say !== undefined) {
      this.say(result.say)
    }

    this.changed()
    return true
  }

  /**
  Play a note picked or changed while the loop is stopped.
  */
  private hearNote({ midi, velocity }: Readonly<LoopNote>): void {
    const { engine } = this
    const from = this.output.playFrame()
    engine.silenceLoop()
    engine.scheduleNote(
      midi,
      from,
      from + Math.round(HEAR_SECONDS * engine.sampleRate),
      velocity
    )
  }

  /**
  Undo on a controller: a snap goes back by itself, before the layer does.
  */
  private pressUndo(): void {
    if (this.editor.active) {
      this.editKey({ char: 'u' })
      return
    }

    const bars = this.looper.undoDouble()
    if (bars !== undefined) {
      this.lost = undefined
      this.say(undoubledText(bars))
      return
    }

    const moved = this.looper.undoSnap()
    if (moved === undefined) {
      this.takeBackLayer()
      return
    }

    this.lost = undefined
    this.say(
      `Put ${notesText(moved)} back where you played ${moved === 1 ? 'it' : 'them'}`
    )
  }

  /**
  Quantise on a controller: it snaps the notes in the loop. Before there are
  any it moves on to the next grid, as 8 does.
  */
  private pressQuantize(): void {
    const pressed = this.looper.pressQuantize()
    switch (pressed.result) {
      case 'snapped': {
        const undo = this.looper.undoNotes > 0 ? '; Undo puts them back' : ''
        this.say(
          `Snapped ${notesText(pressed.moved)} to ${pressed.quantize}${undo}`
        )
        break
      }

      case 'grid': {
        this.sayGrid(pressed.quantize)
        break
      }

      case 'on-grid': {
        const { quantize } = this.looper
        this.say(
          `Every note is on the ${quantize === 'off' ? SNAP_GRID : quantize} grid already: hold Quantise for the next grid`
        )
        break
      }

      case 'grid-off':
      case 'no-loop': {
        this.say('Nothing to snap yet')
        break
      }
    }
  }

  private sayGrid(quantize: Quantize): void {
    this.say(
      quantize === 'off'
        ? 'Notes land where you play them'
        : `Notes snap to ${quantize}`
    )
  }

  private clearNow(): void {
    this.lost = undefined
    this.looper.clear()
    this.say(clearedMessage('the loop'))
  }

  tempo(steps: number): void {
    this.looper.setTempo(this.looper.tempo + steps)
    this.say(`Tempo ${Math.round(this.looper.tempo)}`)
  }

  tap(): void {
    const tempo = this.looper.tap()
    this.say(
      tempo === undefined
        ? 'Tap again to set the tempo'
        : `Tempo ${tempo} from your taps`
    )
  }

  toggleClick(): void {
    this.looper.toggleMetronome()
    this.say(this.looper.metronome ? 'Click on' : 'Click off')
  }

  cycleQuantize(): void {
    this.sayGrid(this.looper.cycleQuantize())
  }

  /**
  Quantise held on a controller: the next grid. Straight after a snap the loop
  is snapped to that one instead.
  */
  holdQuantize(): void {
    this.lost = undefined
    const { quantize, moved } = this.looper.holdQuantize()
    if (moved === undefined) {
      this.sayGrid(quantize)
    } else {
      this.say(
        quantize === 'off'
          ? 'Snap off: the notes are back where you played them'
          : moved === 0
            ? `Every note is on the ${quantize} grid already`
            : `Snapped ${notesText(moved)} to ${quantize}`
      )
    }
  }

  /**
  Shift+8 (*) snaps the notes already in the loop to the grid 8 picked, as
  if they'd been played on it. Backspace puts them back.
  */
  snapLoop(): void {
    const snapped = this.looper.snapLoop()
    switch (snapped.result) {
      case 'snapped': {
        const undo =
          this.looper.undoNotes > 0 ? '; Backspace puts them back' : ''
        this.say(
          `Snapped ${notesText(snapped.moved)} to ${snapped.quantize}${undo}`
        )
        break
      }

      case 'on-grid': {
        this.say(`Every note is on the ${this.looper.quantize} grid already`)
        break
      }

      case 'grid-off': {
        this.say('Pick a grid with 8 first, then * snaps the loop to it')
        break
      }

      case 'no-loop': {
        this.say('Nothing to snap yet')
        break
      }
    }
  }

  /**
  M: turn all the sound off, or back on, as tPiano's M does. The loop
  keeps time and the keys still show what they play, but nothing is heard
  and nothing played meanwhile goes into the loop.
  */
  toggleMute(): void {
    const muted = !this.engine.muted
    this.engine.muted = muted
    this.looper.setMuted(muted)
    this.changed()
  }

  /**
  Esc: let go of every note, the loop's too, and stop the loop.
  */
  silence(): void {
    this.releaseKeys()
    this.stop()
    this.engine.silence()
    this.confirm.cancel()
    // Esc also takes down the problems shown; help still lists them.
    this.messages.dismiss()
    this.say('Silenced')
  }

  /**
  Every key, before it acts: a key other than the one a "press again"
  question waits for forgets the question. `key` is the question the key
  asks, if it asks one.
  */
  hearKey(key: AskKey | undefined, type?: KeyEventType): void {
    this.confirm.key(key, type)
  }

  /**
  Whether a note the arpeggiator plays at `frame` would go round the loop a
  second time: it holds notes no key holds (hold), and a whole loop has gone
  by since the first of them went in. Notes from keys held go in every pass,
  as played.
  */
  private latchedPassDone(frame: number): boolean {
    const { looper } = this
    if (this.held.size > 0 || !this.arp.hold) {
      this.latchedFrom = undefined
      return false
    }

    const tick = looper.tickAt(frame)
    this.latchedFrom ??= tick
    return looper.loopTicks > 0 && tick - this.latchedFrom >= looper.loopTicks
  }

  changed(): void {
    for (const listener of this.listeners) {
      listener()
    }
  }

  dispose(): void {
    this.stopListening()
    this.looper.dispose()
    this.confirm.dispose()
  }

  /**
  Start the note `root`, or the chord on it, for the key `id`.
  */
  private press(
    id: string,
    root: number,
    velocity: number,
    pedalled = false
  ): void {
    const shape = this.chordShape
    const notes = playKey.fitAll(shape ? chordNotes(root, shape) : [root])
    const key: HeldKey = { root, velocity, notes, handles: [], pedalled }
    this.held.set(id, key)
    // A key pressed ends a held arpeggio's one pass.
    this.latchedFrom = undefined
    if (this.engine.arpeggiating) {
      this.engine.arpVelocity = velocity / 127
      for (const note of notes) {
        this.engine.arp.press(note)
      }
    } else {
      const frame = this.output.playFrame()
      key.frame = frame
      for (const note of notes) {
        this.engine.noteOn(note, velocity / 127, frame)
        key.handles.push(
          this.muted ? undefined : this.looper.noteStart(note, velocity)
        )
      }
    }

    this.changed()
  }

  /**
  End what the key `id` started, if it is held.
  */
  private release(id: string): void {
    const key = this.held.get(id)
    if (!key) {
      return
    }

    this.held.delete(id)
    if (this.engine.arpeggiating) {
      // The arpeggiator has each note once, however many keys hold it.
      const others = new Set<number>()
      for (const { notes } of this.held.values()) {
        for (const note of notes) {
          others.add(note)
        }
      }

      for (const note of key.notes) {
        if (!others.has(note)) {
          this.engine.arp.release(note)
        }
      }
    } else {
      // Events that waited together can come on one frame, where the engine
      // takes ends before starts: a note ends after it starts, or it hangs.
      const frame = Math.max(this.output.playFrame(), (key.frame ?? -1) + 1)
      for (const [index, note] of key.notes.entries()) {
        this.engine.noteOff(note, frame)
        this.looper.noteEnd(key.handles[index])
      }
    }

    this.changed()
  }

  /**
  The pedal came up: end the notes only it was holding.
  */
  private releasePedalled(): void {
    for (const [id, { pedalled }] of this.held) {
      if (pedalled) {
        this.release(id)
      }
    }
  }

  /**
  Change the patch as the arrows do, to where the knob is, and say so: the
  panel may be on another page.
  */
  private turnKnob({ key, value }: KnobTurn): void {
    if (this.patch[key] === value) {
      return
    }

    this.hearKey(undefined)
    this.setPatch({ ...this.patch, [key]: value }, this.stateValue.source)
    const { section, label } = patchParam(key)
    this.say(`${section} ${label}: ${paramText(this.patch, key)}`)
  }

  private setModWheel(value: number): void {
    if (value === this.modWheel) {
      return
    }

    this.modWheel = value
    this.playPatch(this.patch)
  }

  /**
  Give the engine `patch`, with the mod wheel's vibrato on top where it is
  deeper than the patch's own. The patch itself, shown and saved, stays as
  it is.
  */
  private playPatch(patch: Patch): void {
    const lfoPitch = Math.max(patch.lfoPitch, this.modWheel * MOD_WHEEL_DEPTH)
    this.engine.patch =
      lfoPitch === patch.lfoPitch ? patch : { ...patch, lfoPitch }
  }

  private setPatch(patch: Patch, source: PatchSource | undefined): void {
    this.playPatch(patch)
    this.update({ patch, source })
  }

  private setArp(arp: ArpSettings): void {
    this.engine.setArpSettings(arp)
    this.update({ arp })
  }

  private update(change: Partial<SynthState>): void {
    this.stateValue = { ...this.stateValue, ...change }
    this.onStateChange?.(this.stateValue)
    this.changed()
  }
}

const isRunning = (state: LooperState): boolean => state !== 'stopped'
