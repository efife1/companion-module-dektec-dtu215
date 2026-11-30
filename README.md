# companion-module-dektec-dtu215

A [Bitfocus Companion](https://bitfocus.io/companion) module that plays MPEG transport-stream (`.ts`) files out of a **DekTec DTU-215** USB modulator, controlled entirely from Stream Deck buttons.

It drives DekTec's command-line player **DtPlay** and modulates **DVB-T** in 5, 6, 7 or 8 MHz. It also has a router-style **source → destination** workflow: pick a clip, then pick the receive path to play it on.

- **Play buttons:** each button plays one file at one frequency, with an optional converter LO (1870 MHz, 9200 MHz or manual) and automatic spectrum inversion for high-side LOs.
- **Source / destination:** source buttons select a TS file. Destination buttons come from a CSV of `path, frequency` rows, and pressing one plays the selected source at that path's frequency.
- **Live button feedback:** the file name or path number, then READY / STARTING / ERROR, or the time through the file while playing. The background turns green, amber or red.
- **TS file picker:** every `.ts` file in a library folder appears in a drop-down on each button.
- **Safety limits:** output level limits, a DTU-215 frequency range check (36–1002 MHz), and a dry-run mode.

> **Status:** v0.5.3, in use on Windows with Companion 5.1.3, DtPlay 4.19.2 and a DTU-215.

## Requirements

| | |
|---|---|
| OS | Windows 10/11 (the PC the DTU-215 is plugged into) |
| Companion | 4.0 or newer (tested on 5.1.3) |
| Hardware | DekTec DTU-215 with the DekTec **Dtu** driver installed |
| Player | DekTec **DtPlay** (tested with v4.19.2), from DekTec's SDK downloads page |

## Quick start

1. Install the DekTec driver and unzip DtPlay. Check that the DTU-215's left LED is steady green.
2. Copy the `companion-module-dektec-dtu215` folder from a release zip into your Companion **Developer modules** folder (for example `C:\CompanionDev\modules\`), or import the `.tgz` package under *Modules → Import module package*.
3. In Companion, add a **DekTec DTU-215** connection and set:
   - **Full path to DtPlay.exe**
   - **TS library folder** (where your `.ts` files are)
   - **Destination CSV file** (only for source/destination use)
4. Drag buttons from **Presets** onto a page.

The full walk-through, including page switching with triggers and troubleshooting, is in **[docs/SETUP-WINDOWS.md](docs/SETUP-WINDOWS.md)**.

## Destination CSV

One row per receive path. `frequency_mhz` is the frequency the DTU-215 modulates. `label` is optional.

```csv
path,frequency_mhz,label
1,439.000,1.4 1 Red
2,430.500,1.4 1 Blue
3,422.000,1.4 2 Red
```

- Row 1 is destination slot 1, row 2 is slot 2, and so on.
- The module re-reads the file a few seconds after it's saved.
- Bad rows (not a number, or outside 36–1002 MHz) show **BAD ROW** and are refused.

See [examples/destinations.csv](examples/destinations.csv).

## Actions

| Action | What it does |
|---|---|
| **Play TS file** | Stops whatever is playing and plays this file at this frequency |
| **Play / Stop TS file** | As above, but pressing again stops it |
| **Stop** | Stops playout |
| **Source: select TS file** | Selects a source; the next destination press plays it. Pressing it again clears it |
| **Source: clear selection** | Cancels the selected source |
| **Destination: play selected source** | Plays the selected source at the frequency in this CSV row (slot) |
| **Reload destination CSV** | Re-reads the CSV immediately |
| **Rescan TS library** | Re-reads the TS library folder immediately |

## Feedbacks

| Feedback | Type | Use |
|---|---|---|
| **Button label & playout status** | advanced | Shows the file name or path number and the live status on play, source and destination buttons. Included in every preset |
| **Stream is playing** | boolean | Green while the matching file/frequency is on air |
| **Stream is starting / stopping** | boolean | Amber during start/stop |
| **Playout error** | boolean | Red after a failure or refused press |
| **A source is selected** | boolean | True while a source waits for a destination |
| **Playout state is…** | boolean | Match a specific state |

## Variables

| Variable | Meaning |
|---|---|
| `state` | idle, starting, playing, stopping, error |
| `ts_file`, `ts_name` | File on air (full path / name) |
| `center_mhz`, `lo_mhz`, `lo_side`, `dtu_mhz`, `inverted` | Frequency plan of the current stream |
| `bandwidth_mhz`, `level_dbm`, `ts_rate` | Modulation of the current stream |
| `elapsed`, `position`, `duration`, `loop` | Time on air, estimated position in the file, file length, pass number |
| `armed`, `armed_source`, `armed_file` | Source selection (`armed` is 1/0, used by the page-switch triggers) |
| `dest_count`, `dest_status` | Destination CSV status |
| `dest_<n>_path`, `dest_<n>_mhz`, `dest_<n>_label` | Each destination slot's CSV row |
| `onair_path`, `onair_label` | Destination now on air |
| `library_count`, `library_status` | TS library status |
| `last_error`, `command` | Last error, and the exact DtPlay command line |

## How it works

When a button is pressed, the module works out the DTU-215 frequency and runs DtPlay with the matching command-line arguments. It treats DtPlay as playing once it has run for the start-up grace period (1.5 s by default) without exiting, because DtPlay exits immediately with an error message if anything fails. Only one stream can play at a time, since the DTU-215 has a single RF output, so pressing another button switches streams.

Design notes, Companion 5 specifics and known limitations are in **[docs/DESIGN.md](docs/DESIGN.md)**.

## Development

```bash
npm install
npm test           # 38 unit tests (RF maths, CSV, engine, button logic)
npm run package    # builds dektec-dtu215-<version>.tgz
```

To use a build as a Companion developer module, extract the `.tgz` and rename its `pkg/` folder to `companion-module-dektec-dtu215`. Put it in your developer modules folder, then restart the connection.

The module uses `@companion-module/base` 1.12 and declares the `child-process` and `filesystem` permissions. It needs them to start DtPlay and to read the TS library and CSV.

## License

MIT. See [LICENSE](LICENSE). DekTec, DTU-215, DtPlay and StreamXpress are products of DekTec Digital Video B.V. This project isn't affiliated with DekTec or Bitfocus.
