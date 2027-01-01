# tSynth 🎹

[![npm](https://img.shields.io/npm/v/@gfargo/tsynth)](https://www.npmjs.com/package/@gfargo/tsynth)
[![Node.js 22+](https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![Built with Ink](https://img.shields.io/badge/built%20with-Ink-7c3aed)](https://github.com/vadimdemedes/ink)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A polyphonic synth for your terminal, built with TypeScript, React and [Ink](https://github.com/vadimdemedes/ink).

Play leads, pads and chords on your keyboard, shape the sound while it plays, and let the arpeggiator run over a chord while you record a loop to play over. tSynth makes its own sound, so there's nothing to download, and it plays in time with tDrums, tPiano, tBass, tBand and tFx.

![tSynth arpeggiating a held minor seventh chord while the filter cutoff is swept up and back down](media/tsynth-arp.gif)

- **Eight voices**, each with two oscillators (saw, square, triangle or sine), a sub oscillator and noise
- **A filter** with four modes, its own envelope, key tracking and drive
- **An LFO** that can bend the pitch, move the filter, the volume or the width
- **Poly, mono and legato** voice modes, with glide
- **Fourteen patches** to start from, from pads and strings to acid, wobble and bells, and four number keys to keep your own on
- **An arpeggiator** with seven modes, six rates, up to four octaves and a hold
- **One-key chords**: thirteen shapes, from major to ninths, under every note key
- **MIDI keyboards**: plug one in and play, with its own velocity, sustain pedal, wheels, knobs and transport buttons
- **A looper** that records what you play, closes the loop on your second `Enter` and keeps recording over it in layers
- **WAV and MIDI export** of your loop, from inside the app or the command line
- **Plays in time with tDrums, tPiano, tBass, tBand and tFx** with `--sync`

## Install

tSynth needs Node.js 22 or newer.

```bash
npx @gfargo/tsynth
# or
npm install --global @gfargo/tsynth
tsynth
```

For the best sound, install [SoX](https://sourceforge.net/projects/sox/) (`brew install sox`, `apt install sox` or `winget install sox`). See [Sound](#sound).

When a newer version is out, tSynth says so once a day and prints the command that updates it when you quit. It never updates by itself. `TSOUNDKIT_UPDATES=off` turns this off, and `npx @gfargo/tmusic update off` does it for good, in every app.

## Playing

Notes sit on the middle letter row, laid out like a piano as in tPiano: `A` is C, `S` is D, up to `'`, with the black keys on the row above (`W E` `T Y U` `O P`). Hold `Shift` for a louder note. `Z` and `X`, or `[` and `]`, move the keys an octave down or up.

![The main screen: the patch panel with the filter's cutoff picked, a C major chord held on the keyboard](media/tsynth-main.svg)

| Keys                                        | What they do                                               |
| ------------------------------------------- | ---------------------------------------------------------- |
| `A S D F G H J K L ; '` and `W E T Y U O P` | Play a note (`Shift`: louder)                              |
| `Z` `X` or `[` `]`                          | Octave down / up                                           |
| `C` / `Shift+C`                             | Next chord shape / back (off plays single notes)           |
| `Q` / `R`                                   | Arpeggiator on or off / hold                               |
| `V` / `Shift+V`                             | Next patch / back                                          |
| `1`–`4` / `Shift+1`–`4`                     | Play a kept patch / keep this patch there (press twice)    |
| `Tab` / `Shift+Tab`                         | Next section of the panel / back                           |
| `↑` `↓`                                     | Pick a setting                                             |
| `←` `→` (`Shift`: further)                  | Change it                                                  |
| `Enter`                                     | Record, close the loop, overdub                            |
| `Space`                                     | Play or stop the loop                                      |
| `Backspace`                                 | Take back the last note, or a clear                        |
| `Delete` (or `Shift+Backspace`)             | Take back the last layer                                   |
| `Ctrl+Y`                                    | Bring back what was taken back, or an edited patch         |
| `\`                                         | Clear the loop (press twice)                               |
| `-` `=` (`Shift`: ±5) / `0`                 | Tempo down, up / tap the tempo                             |
| `5` / `8`                                   | Click on or off / grid for the notes you record next       |
| `*` (`Shift`+`8`)                           | Snap the notes already in the loop to that grid            |
| `,` `.` / `>`                               | Go to another loop / copy this one into the next empty one |
| `6`                                         | Keep what you just played, though nothing was recording    |
| `Ctrl+E` (or `7`)                           | Edit the loop's notes on the piano roll                    |
| `&` (`Shift+7`)                             | Make the loop twice as long, the second half a copy        |
| `M`                                         | Mute all sound, or bring it back                           |
| `9`                                         | Export the loop as WAV and MIDI                            |
| `?` (or `/`)                                | Show or hide the help (`↑` `↓` or `PgUp` `PgDn` page)      |
| `Esc`                                       | Silence everything, hide problems, or close the help       |
| `Ctrl+Z`                                    | Suspend to the shell (`fg` brings it back)                 |
| `Ctrl+C`                                    | Quit (your patches and loop are saved)                     |

The keys tSynth shares with [tPiano](https://github.com/gfargo/tPiano), [tDrums](https://github.com/gfargo/tDrums), [tBass](https://github.com/gfargo/tBass) and [tBand](https://github.com/gfargo/tBand) come from one key map in [tSoundKit](https://github.com/gfargo/tSoundKit), so `Enter`, `Space`, `Backspace`, `Ctrl+Y`, `-` `=`, `0`, `\`, `?`, `Esc` and `Ctrl+Z` are on the same keys in each. A few differ: `5` turns the click on and off everywhere but tDrums, which uses `B`; `8` picks a grid for new notes and `*` snaps the loop to it, as in tPiano and tBand, while tDrums and tBass have no snap; `9` writes WAV and MIDI as in tPiano, tDrums and tBass, while tBand saves MIDI from its Song screen; `/` opens the help too, as in tPiano, tDrums and tBass; `[` `]` change the octave as in tPiano, tBand and tBass; and `M` mutes all sound as in tPiano. While muted the header says `muted`, the loop keeps time and the keys still light up, but nothing is heard and nothing you play goes into the loop until `M` brings the sound back.

### Patches and the panel

The panel shows the patch you're playing, one section at a time in a narrow window and side by side in a wide one: oscillators, filter, filter envelope, amp envelope, LFO, voice and arpeggiator. `Tab` moves between sections, `↑` `↓` pick a setting and `←` `→` change it while you play, with `Shift` for bigger steps. The picked setting is highlighted, and the header marks a patch you've changed with `*`. When the window is too small for every section, a line under the panel says which page you're on and what `Tab` reaches on the others, such as `1/2  Tab → voice, arpeggiator`.

`V` and `Shift+V` step through the patches tSynth comes with (`tsynth patches` lists them):

| Patch       | What it is                                                     |
| ----------- | -------------------------------------------------------------- |
| Init        | Two slightly detuned saws through the filter, a starting point |
| Warm Pad    | Wide, detuned saws with a slow attack and a soft filter        |
| Glass Pad   | A triangle and a saw an octave up, with a slow vibrato         |
| Strings     | Detuned saw and square with a gentle swell and vibrato         |
| Brass       | A filter that opens on every note, brighter when you play hard |
| Saw Lead    | A legato lead with glide, vibrato and some drive               |
| Square Lead | Two squares an octave apart, with glide and a moving width     |
| Pluck       | A short, bright attack that closes fast                        |
| Bell        | Two sines a fifth and an octave apart that ring and fade       |
| Acid        | A mono saw with high resonance, drive and glide                |
| Sub Bass    | A sine and a square an octave down, with the sub oscillator    |
| Wobble      | A mono bass with the LFO on the filter                         |
| Arp Pluck   | A tight pluck made for the arpeggiator                         |
| Organ       | Sines and a sub, with a little tremolo                         |

Once you change a setting, the patch is your own. `V` and `1`–`4` still switch at once; switching away from a patch you've changed says so, such as `replaced your edited Warm Pad*`, and `Ctrl+Y` brings it back. `Shift+1` to `Shift+4` keep it on a number key (press twice to replace one already there), and `1`–`4` bring it back. The patch you play, your kept patches and the arpeggiator are saved as you go.

### Chords and the arpeggiator

`C` puts a chord shape under every note key, so one key plays the whole chord: major, minor, 7, m7, maj7, sus2, sus4, add9, m9, dim, aug, fifths and octaves. `Shift+C` goes back, and going past either end plays single notes again. The line above the keys names the chord you're holding, such as `C major` or `A m7`, when the window has room for it.

`Q` turns the arpeggiator on: hold some keys, or one key with a chord shape, and it plays their notes one at a time on the beat. Its section in the panel sets the mode (`up`, `down`, `up-down`, `down-up`, the `order` you pressed them in, `random`, or the whole `chord` on each step), the rate (`1/4` to `1/32`, with triplets), how many octaves it climbs (one to four) and the gate, from short to tied. `R` turns on hold, so the arpeggio keeps going after you let go, and the next keys you press start a new one. Held while you record over the loop, one pass of the arpeggio goes in, then the arpeggiator lets go and the loop plays it, rather than stacking another copy every pass.

Mono and legato patches (Saw Lead, Square Lead, Acid, Sub Bass, Wobble) play one note at a time: with a chord shape on, a key plays the chord's top note, only that key lights, and tSynth says so.

### MIDI keyboards

The [MIDI guide](https://music.griffen.codes/docs/tsynth/midi) has every control in tables, and [what a Launchkey MK3 does](https://music.griffen.codes/docs/midi/launchkey-mk3). To get your controller's pads and knobs supported, [request it](https://music.griffen.codes/midi#request).

Plug in a MIDI keyboard, before or after you start tSynth, and play: the header names it (`midi: KeyStep 37`). It plays every note it has, whatever octave the letters are on, each as loud as you strike it (as far as the patch's velocity setting goes). Its notes work as the letters' do: a chord shape picked with `C` plays the whole chord from each key (keep pressing `C`, or `Shift+C` to go back, until the line above the keys says `one note a key`, for single notes), the arpeggiator runs over the keys you hold, and what you play goes into the loop with its velocity. The keys drawn on screen light only for the notes they cover.

- **The sustain pedal** holds the MIDI keyboard's notes after you let go, and keeps them in the arpeggio while it's down. It doesn't hold notes played on letters.
- **The mod wheel** adds up to a semitone of vibrato, at the speed and shape of the patch's LFO, on top of everything playing. It doesn't change the patch, and isn't recorded.
- **The pitch wheel** bends what you play, and the arpeggio, up to two semitones each way. The loop stays on pitch, and the bend isn't recorded.
- **Faders**: The first fader is how loud tSynth plays, and its header says `vol 64%` until it is full again. In a jam each app has a fader of its own, in the order they were started, and the ninth is all of them.
- **The knobs** change the patch as `←` `→` do, and the message line says what each is set to. On a controller tSynth knows, such as a Launchkey, MPK mini or MiniLab, they are, from the left: cutoff, resonance, filter envelope amount, amp attack, amp release, LFO rate, LFO to filter and volume. On any other, the controller numbers MIDI sets aside for a sound work: 74 is the cutoff, 71 resonance, 73 attack and 72 release. A setting jumps to where the knob is when you turn it.
- **Drum pads** are left out, so they don't sound as low synth notes. On a device tSynth doesn't know, that means notes on MIDI channel 10; put a keyboard set to it on another channel.
- **The buttons** work the loop on a controller tSynth knows by name, such as a Launchkey: Play, Stop, Record and Loop. Record starts a take, and pressing it again closes the take and plays it (`Enter` goes on recording a new layer); after that it starts and stops adding a layer. Capture MIDI keeps what you just played, though nothing was recording. Loop also closes a take, and never starts one. Hold Loop to make the loop twice as long, the second half a copy of the first. Where it has them, Click and Undo do what `5` and `Delete` do, and Quantise snaps the notes already in the loop to the grid, or to 1/16 notes with the grid off. Undo then puts them back, unless `--undo 0` keeps nothing to put back. Hold Quantise for the next grid, which snaps them to that one instead, and with nothing recorded a press does the same as `8`. Up and down change the patch, ▶ (scene launch) plays from the top and Stop Solo Mute mutes. Hold Undo to clear the whole loop, and press it again to bring it back.
- The other faders do nothing in tSynth.

In a jam started by [tMusic](https://github.com/gfargo/tMusic) one controller plays every app in turn: Device Select and Device Lock pick which, or the track buttons on one without those, and the header says `midi: on tbass` while it plays another. Stop twice stops them all. To do the same by hand, start each app with `--sync`: it takes turns by itself, and its fader works all the time. `--midi auto:all` plays it always, whichever app is picked.

With recording off, whatever you play goes over the loop, on a patch that plays one note at a time too: your notes have a voice of their own. While recording they share the loop's voice, to sound as they will once they're in it.

On a Launchkey MK3 the other buttons work inside the app. Up and Down go through the patches. The track buttons go through the [four loops](#four-loops), and holding track right copies this one to the place beside it. Its screen shows the patch, the loop, the number of layers and a knob's name and setting as each changes.

On a Novation Launchkey MK3, the screen names the patch and says when the loop plays or records. The keyboard goes back to normal when the app quits. To leave it alone, such as for a DAW, run `tmusic lights off`, or put `{"midiLights": false}` in the `settings.json` of the `tsoundkit` config folder, beside tSynth's own.

`Esc` and `Ctrl+Z` let go of its notes and pedal too, and pulling the device out ends them. Every note ends when you let go of its key, even in a terminal that doesn't report key releases.

tSynth listens to every MIDI device unless you choose: `--midi keystep` listens only to devices with that in their name, and `--midi off` to none. After a colon you can pick parts of the device, from `keys`, `pads`, `knobs`, `faders` and `buttons`: `--midi auto:keys` leaves the knobs alone, and `--midi auto:keys+pads+knobs` plays the pads as notes too. Keep the choice as `midi` in the [settings file](#settings). If a device by that name isn't there, tSynth says which ones are, and connects once it's plugged in.

MIDI uses [`@julusian/midi`](https://github.com/Julusian/node-midi), an optional native module that npm installs along with tSynth. Where it can't be installed or loaded, tSynth runs without MIDI. On Linux it needs ALSA's sequencer.

### Looping

Press `Enter`, and recording starts from your first note. Press `Enter` again to close the loop: it plays back from the top and keeps recording over itself, a layer each pass. Press `Enter` once more to just play it. `Space` plays and stops the loop, `Backspace` takes back the last note and `Delete` (or `Shift+Backspace`) the last layer. `Ctrl+Y` brings back what was taken back, newest first, until you record a new note. `\` clears the loop when pressed twice within a few seconds (any other key forgets the question), and `Backspace` brings a cleared loop back. The header shows where the loop is and how many layers it has, such as `● 1.2 of 2 bars overdub 2 layers`.

![Overdubbing on a two-bar loop with the Pluck patch](media/tsynth-loop.svg)

The loop is saved as you go, and opens, stopped, the next time you start tSynth: `Space` plays it. `--fresh` starts on an empty loop and leaves the last one in its place (with all four in use, recording then replaces them). `8` picks a grid the notes you record next snap to, and `5` turns the click off and on (the header says `click off` while it is off). Changing the grid leaves notes already recorded where they are; `*` (`Shift`+`8`) snaps those to the grid too, keeping their lengths, as if you'd played them on it. `Backspace` puts them back where you played them, and `Ctrl+Y` snaps them again.

The loop is as long as the first take, and everything after it goes round in that. To let the second time round go another way, press `&` (`Shift+7`), or hold Loop on a controller: the loop becomes twice as long, the second half a copy of the first, and plays on without a break. Then record over it or edit the copy. `Backspace` makes it as long as it was. It goes up to 64 bars.

#### Four loops

There are four loops, each with its own notes, length and undo. The tempo, the grid and the click are the same for all.

- `,` and `.` go to the loop before or after: on the next bar while one plays, at once when stopped. An empty one stops the loop there, ready for `Enter`.
- `>` (`Shift`+`.`) copies this loop to the place beside it, moving the ones after along, and carries on with the copy, without a jump. Add to it or take notes back, and the first is still there. A loop with notes is never written over.
- `6` captures: it keeps what you just played, though nothing was recording. Over a playing loop, the last pass you played becomes a layer. With no loop yet, what you played since the last pause of four seconds becomes one and starts playing, in time with the other apps with `--sync`, and otherwise at the tempo it sounds like you played at. The arpeggiator's notes are captured too.

The header says which loop you're on once you use more than one, such as `loop 2/4`, or `loop 2/4 → 3` while the next one waits for its bar. All four are saved.

Press `?` at any time for the full list of keys. tSynth needs at least 40×18; anything smaller shows a note asking for more room while the sound keeps playing.

![The tSynth help screen, page 1 of 2, with the turn-pages footer](media/tsynth-help.svg)

## Playing in a key

`--key "D celtic"` keeps what you play in one scale: a key next to it plays the nearest note in it, so whatever you play goes with the instrument beside you. Name a scale (`"Am"`, `"E dorian"`, `"G minor pentatonic"`, `"D kurd"`), an instrument (`"C harmonica"`, `"C harmonica 2nd"` for one played in 2nd position, `"D whistle"`, `"C kalimba"`), or the notes themselves, the main one first (`"D3 A3 C4 D4 E4 F4 G4"`). Chords change to fit too. The header shows the key.

In a jam, [tMusic](https://github.com/gfargo/tMusic) sets it for every app at once: `tmusic key "D celtic"`, also while the jam plays, and `tmusic key off`.

## Options

```text
--patch, -p      Patch to start on, by number or name (see tsynth patches)
--tempo, -t      Tempo in BPM, 40-240
--output         Sound output to use: pacat, aplay, sox, ffplay, ..., or none
--stream         Custom command that plays raw audio from stdin
--latency        Output latency in seconds, to line up recorded notes
--undo           Notes Backspace can take back, 0-1000 (default 50)
--sync           Play in time with tPiano, tDrums, tBass or tBand running with --sync in another terminal
--key            Keep what you play in a scale: a key next to it plays the nearest note in it. A scale such as "D celtic" or "Am", an instrument such as "C harmonica" or "D whistle", or its notes, as in "D E F G A C"
--midi           Which MIDI keyboards play it: auto (default), off or part of a device's name, and parts of it, such as auto:keys; in a jam it takes turns with the other apps, and auto:all plays it always
--no-fx          Don't send to tFx (sends only while tFx is running)
--fresh          Start without the loop kept from last time
--loops          With export: how many times to play the loop, 1-64 (default 1)
--force          With export: replace the file if it already exists
```

Your patches and the arpeggiator are saved to `patches.json`, and your loop to `loop.json`, in your config folder (`~/.config/tsynth` on Linux, `~/Library/Application Support/tsynth` on macOS, `%APPDATA%\tsynth` on Windows) whenever you change them. If one of these files can't be read, tSynth starts fresh, says so, and keeps the old file as a copy such as `patches.broken-20261219-101500.json` next to it (it never saves over a file it couldn't read or copy aside). A save that fails shows on screen until a later save works.

### Settings

To skip typing the same flags every time, put them in `settings.json` in the same folder:

```json
{
  "output": "sox",
  "latency": 0.062,
  "exportFolder": "~/Music",
  "theme": "light"
}
```

| Key            | Same as     | Value                                                                                                                                                                                                               |
| -------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `output`       | `--output`  | A player name, or `none`                                                                                                                                                                                            |
| `stream`       | `--stream`  | A command that plays raw audio from stdin                                                                                                                                                                           |
| `latency`      | `--latency` | Output latency in seconds                                                                                                                                                                                           |
| `playerBuffer` |             | Makes the sound player's buffer 1 to 4 times bigger (default 1): more delay, fewer dropouts on a slow or busy machine. ffplay has no buffer to set                                                                  |
| `keys`         |             | Moves shared keys, see below                                                                                                                                                                                        |
| `undo`         | `--undo`    | Notes `Backspace` can take back, 0 to 1000                                                                                                                                                                          |
| `tempo`        | `--tempo`   | Tempo in BPM, 40 to 240                                                                                                                                                                                             |
| `midi`         | `--midi`    | The MIDI keyboards to play from: `auto` (the default, every one), `off`, or part of a device's name, with the parts to use after a colon, such as `auto:keys` (see [MIDI keyboards](#midi-keyboards))               |
| `exportFolder` |             | Where the export key and `tsynth export` with no file name save (the folder you started in unless set; made if it isn't there). `~` is your home folder, and a relative path starts from the settings file's folder |
| `theme`        |             | `auto` (the default: from the terminal's background), `dark` or `light`                                                                                                                                             |

Every key is optional, and a flag typed on the command line wins over the file. tSynth only streams, so a `player` in the file has no effect and is named as a problem at the start.

#### Moving keys

`keys` moves the keys tSynth shares with the other apps. It maps an action to a key, or a list of keys:

```json
{ "keys": { "record": "r", "playStop": ["Space", "p"], "help": "h" } }
```

The actions are `record`, `playStop`, `takeBackNote`, `takeBackLayer`, `bringBack`, `clear`, `tempoDown`, `tempoUp`, `tapTempo`, `click`, `quantize`, `snapLoop`, `exportMidi`, `help` and `silence`. A key is `Enter`, `Space`, `Esc`, `Tab`, `Backspace`, `Delete`, an arrow, or a letter, digit or symbol, with `Ctrl+`, `Alt+` or `Shift+` in front. `tempoUp` and `tempoDown` can't be on a key that needs Shift, because Shift makes them step by 5. Where a terminal sends Alt with every key, a key still works as it does without Alt.

What can't be bound: `quit` and `suspend` stay on Ctrl+C and Ctrl+Z, and no other action can take those. F1 to F12, Home, End, Insert, PgUp and PgDn can't be used. `sampleSets` isn't an action in tSynth, as it plays its own patches. A key that tSynth already uses (the note keys, `Z X [ ]`, `C`, `Q`, `R`, `V`, `M`, `1`-`4`, `Tab` and the arrows) or another action has is turned down: the action keeps its key, and the problem is shown at the start. The footer and the help show the keys you chose.

### Editing notes

`Ctrl+E`, or `7`, puts the loop on a piano roll in the panel's place, with one note picked out, and the last line shows the keys. It works while the loop plays, and you hear each change on the next pass. Stopped, you hear each note as you pick it.

What you do is done to every note picked. To transpose the loop, press `Ctrl+E`, `Tab`, then `↑` or `↓`. Picked notes move together and keep their timing, and transposing stops for all of them when one reaches the end of the keys, so chords keep their shape. In a long loop the roll shows the bars around the notes you picked.

| Key                    | What it does                                                        |
| ---------------------- | ------------------------------------------------------------------- |
| `←` `→`                | Pick the note before or after. With `Shift`, pick more              |
| `Tab`                  | Pick every note, or go back to one                                  |
| `↑` `↓`                | Transpose by a semitone (`Shift`: an octave)                        |
| `,` `.`                | Earlier or later, by the grid `8` picks, or a sixteenth without     |
| `[` `]`                | Shorter or longer, by the same step                                 |
| `{` `}`                | Softer or louder                                                    |
| `I`                    | Copy to just after, with the copy picked, so `I` again adds another |
| `Delete`               | Take out                                                            |
| `U` / `Y`              | Undo / redo, all the notes of a change at once                      |
| `Ctrl+E`, `Esc`, Enter | Done                                                                |

The other note keys and `Space` do what they always do.

### Exporting

```bash
tsynth export loop.wav             # render the loop with the patch you're playing
tsynth export loop.wav --loops 4   # play it four times
tsynth export loop.mid             # a MIDI track for your DAW
tsynth export                     # a new .wav in your exportFolder
```

The WAV keeps the patch's release ringing out after the last note. Export writes `.wav` or `.mid` files only, and won't replace a file that's already there unless you add `--force`. With no file name, `tsynth export` writes a new `tsynth-loop-<time>.wav` in the `exportFolder` setting's folder (made if it isn't there), or in the folder you're in if it isn't set. A path you type wins, and a relative one starts from the folder you're in. `9` inside tSynth writes both files to the same place, with a new name each time; if a file of that name is there anyway, nothing is written and the message says `… is there already; nothing was saved`. The WAV is rendered and written in slices, so the screen keeps drawing and the sound keeps playing, and the message line shows how far it has got, such as `Writing tsynth-loop-20261219-101500.wav… 40%`. A WAV file can be at most 20 minutes long (counting the loops, not the tail), and a longer one is turned down before any work is done. A file is written whole or not at all.

### Playing with tDrums, tPiano, tBass, tBand and tFx

Start tSynth with `--sync`, and [tDrums](https://github.com/gfargo/tDrums), [tPiano](https://github.com/gfargo/tPiano), [tBass](https://github.com/gfargo/tBass), [tBand](https://github.com/gfargo/tBand) or [tFx](https://github.com/gfargo/tFx) with `--sync` in another terminal, and they play on one beat:

```bash
tdrums --sync   # in one terminal
tsynth --sync   # in another
```

The first app you start leads and the others follow its tempo. The loop starts on the next bar of the shared beat, the arpeggiator steps in time with that beat, and a tempo change in any app reaches all of them. tFx follows the beat too, so its echo lands on it. Until the loop's first bar, the top line counts down the beats to it, such as `▶ starts on the next bar, in 3 beats`. The same line says how the link stands, such as `sync: following tdrums` (shorter as the window narrows: `sync: following`, `sync: follow`), or `sync: leading, no other apps yet` while tSynth is on its own. When the others play at a tempo tSynth can't (it goes from 40 to 240 BPM), the line says `sync: out of time` and a message names the tempos. The apps link on the same computer, for the same user.

You can play two of them: start tSynth again in another terminal and it is `tSynth 2`, on its screen, in the other apps and in tFx, and keeps its own patches and loops, in `patches-2.json` and `loop-2.json`. Each takes the lowest free number as it starts, so the one you start first is always plain tSynth.

### Playing through tFx

Run [tFx](https://github.com/gfargo/tFx) in another terminal and tSynth's sound goes through its reverb and echo:

```bash
npx @gfargo/tfx   # in one terminal
tsynth            # in another
```

While tFx plays tSynth, the header says so, such as `→ tFx Dub`. Nothing changes while tFx isn't running; tSynth plays as it always did and finds tFx when it starts. `--no-fx` turns the sending off.

## Key releases and your terminal

tSynth uses the [kitty keyboard protocol](https://sw.kovidgoyal.net/kitty/keyboard-protocol/) to learn when you let go of a note, so a held note sounds as long as you hold it. kitty, Ghostty, foot, Alacritty, WezTerm (with `enable_kitty_keyboard = true`), iTerm2 3.5 or newer, Windows Terminal 1.25 or newer and VS Code's terminal report releases. Everywhere else, every note still plays; tSynth estimates the release from your keyboard's auto-repeat, and says so once when it starts to. `R` holds an arpeggio however your terminal reports keys.

tSynth asks the terminal for its background and draws in colors that read on it, dark or light; `"theme"` in the settings file picks one. Set `NO_COLOR` to draw without colors. Held keys and the picked setting then show in reverse video.

## Sound

tSynth mixes its own audio and streams it to one long-running player, so every note lands on time. It looks for one of these on your `PATH`:

- `pacat` (PulseAudio and PipeWire) or `aplay` (ALSA) on Linux
- `play` from SoX, or `ffplay`, anywhere

With none of them, tSynth still runs and keeps time. The header says `sound: no player` and a line at the start tells you what to install, such as `Install SoX (brew install sox) or FFmpeg to hear tSynth.` With `--output none` the header says `sound: off`, and if the player stops working and none other takes over, `sound: sox failed` (or whichever player gave up).

To use another player, pass a command that reads raw 16-bit little-endian audio from stdin:

```bash
tsynth --stream "pacat --raw --format=s16le --rate={rate} --channels={channels}"
```

If recorded notes land a little late, set your output's delay with `--latency 0.05` or as `latency` in your [settings file](#settings).

## Development

```bash
yarn install
yarn build        # compile to dist
yarn dev          # recompile on change
yarn test         # build, then run the tests
yarn lint         # prettier and xo
yarn screenshots  # retake the readme's screenshots (needs tmux; ffmpeg for the GIF)
```

- `src/machine.ts` is the synth itself, with no UI: held keys, chords, the arpeggiator, patches and the looper. The Ink app in `src/ui` only renders its state and sends it keys.
- `src/midi.ts` says which parts of a MIDI controller play tSynth, and what each knob turns.
- `src/engine.ts` plays the notes on tSoundKit's polyphonic synth, on their exact sample.
- `src/panel.ts` lays out the panel's sections and rows; `src/state.ts` saves and loads patches.
- The synth voice, the patches, the arpeggiator, chord shapes, the looper, MIDI keyboards, key press and release, the shared key map, settings, sync, WAV and MIDI come from [tSoundKit](https://github.com/gfargo/tSoundKit).
- `scripts/scenes.mjs` lists the pictures in `media`, and `yarn screenshots` (`tsoundkit-shots`) retakes them from the built app, in tmux, with nothing from your home folder. `yarn screenshots tsynth-help` retakes just one.

## Releasing

Releases are made by [release-please](https://github.com/googleapis/release-please) from [Conventional Commits](https://www.conventionalcommits.org/) on `main`. It keeps a release pull request open that bumps the version and updates `changelog.md`. Merging that pull request tags the release and stages it on npm from GitHub Actions, with provenance. It goes live once a maintainer approves it under Staged Packages on npmjs.com.

## License

MIT © gfargo
