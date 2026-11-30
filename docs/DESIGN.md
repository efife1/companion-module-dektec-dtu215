# Design notes

Developer notes on how the module is put together, Companion 5 specifics found during testing, and known limitations.

## Layout

| File | Responsibility |
|---|---|
| `src/main.js` | Companion instance: config, button registry, play/source/destination logic, button display |
| `src/actions.js` | Action definitions (Play, Play/Stop, Stop, Source, Destination, Rescan, Reload) |
| `src/feedbacks.js` | Feedback definitions, including the advanced *Button label & playout status* |
| `src/presets.js` | Presets, generated from the TS library and the destination slot count |
| `src/variables.js` | Variable definitions and values |
| `src/config.js` | Connection settings |
| `src/rf.js` | Pure RF maths: LO conversion, range checks, DVB-T TS rate, DtPlay argument list |
| `src/engine.js` | Runs DtPlay as a child process; state machine idle → starting → playing → stopping / error |
| `src/library.js` | Scans the TS library folder |
| `src/destinations.js` | Parses the destination CSV |
| `src/statusbar.js`, `src/png.js` | Optional graphic status strip (5×7 pixel font, minimal PNG encoder) |
| `test/` | `node --test` unit tests; `fake-dtplay.js` stands in for DtPlay |

## Playout

- **DtPlay is the engine.** For each play, the module builds a command such as

  `DtPlay.exe <file> -t 215 -n 1 -mt DVBT -mf 435.000 -mB 8 -mC QAM16 -mc 2/3 -mG 1/32 -mT 8k -ml -50.0 -r <rate> -l 0 -msi`

  and starts it with `child_process.spawn`, with no shell and the window hidden.
- **Confirming it's playing.** DtPlay exits with code −1 and a message on any error: device not found or busy, file won't open, invalid parameters. If it's still alive after the grace period (1500 ms), the module counts it as playing. DtPlay doesn't flush its output while running, so its startup report only reaches the module when it exits.
- **Stopping.** The module terminates the process (TerminateProcess), followed by `taskkill /T /F` if it hasn't exited after 3 s.
- **One stream at a time.** Start/stop requests are queued, so double presses can't leave two DtPlay processes running.
- **Watchdog.** A looping stream that exits unexpectedly is restarted once, and then shown as an error.
- **TS rate.** For DVB-T, DtPlay takes the rate from the modulation settings and ignores `-r`. The module still computes it (EN 300 744) for the `ts_rate` variable and the position estimate.

## Frequency plan

- **Play buttons:** the operator enters the receive centre frequency and an LO.
  - High side: DTU = LO − f, with the spectrum inverted.
  - Low side: DTU = f − LO.
  - None: DTU = f.
  The result must be within 36–1002 MHz.
- **Destination buttons:** the CSV frequency is the DTU frequency directly. Spectrum inversion is a connection setting, on by default because the receive chain uses the 1870 MHz high-side converter.

## Button display on Companion 5

Companion 5 uses layered buttons. A new button has only **canvas, background and text** layers. A module changes a button's look through an advanced feedback, whose result is mapped onto those layers by *Style Overrides*:

- `text`, `color` and `bgcolor` map onto layers every button has. This is the default status display.
- `png64` maps onto an **Image** layer, which new buttons don't have. That's why the graphic strip is opt-in.
- `imageBuffer` is the old format. It only shows if someone maps it by hand, so the module doesn't use it.

The advanced feedback knows what each button does because the actions declare `subscribe` / `unsubscribe`. Companion calls these when an action is added or its options change, and the module keeps a registry keyed by `controlId`.

## Companion sandbox

`@companion-module/base` 1.12 runs modules with Node's permission model. The manifest requests:

- `child-process`: to start DtPlay. Companion shows this to the user as a module that runs other programs.
- `filesystem`: to check DtPlay and the files exist, scan the library, read the CSV, and get file sizes.

## Page switching

A module can't change surface pages. Selecting a source sets `armed = 1`, and a take, cancel or re-press sets it back to `0`. Two Companion triggers (condition `armed = 1`, events *becoming true* / *becoming false*) switch the Stream Deck between the source and destination pages. Set-page actions placed directly on the buttons also work.

## Known limitations / ideas

- **No NexGen Rx Control integration yet.** Frequencies come from the buttons or the CSV. Rx Control (in-house, a TCP client to the receiver racks on port 10001) exposes no query interface. Reading its window with UI Automation, or adding a small read-only endpoint to it, are the options recorded in the design doc.
- The position in the file is an estimate.
- Only DVB-T is offered. The DTU-215 also does ATSC 8-VSB, QAM and others, and `rf.js` could be extended.
- A DTAPI-based helper could replace DtPlay to allow retuning without restarting playout and to report live buffer status.
