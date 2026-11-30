## DekTec DTU-215

Plays `.ts` files out of a DekTec DTU-215 USB modulator (DVB-T) using DekTec **DtPlay.exe**. Companion must run on the Windows PC the DTU-215 is plugged into.

### Before you start

1. Install the DekTec **Dtu** driver with the DTU-215 unplugged, then plug it in. The left LED must be **steady green**.
2. Unzip **DtPlay** from DekTec's SDK downloads page, then set its path below.
3. **Close StreamXpress** before playing. Only one program can use the DTU-215 at a time.

### Connection settings

- **Full path to DtPlay.exe** (quotes from *Copy as path* are fine).
- **Device number:** 1 with one DTU-215.
- **TS library folder:** its `.ts` files fill the file drop-down on every button. Tick **Include subfolders** to list files in subfolders too.
- **Lowest / highest allowed output level:** buttons outside this range are refused.
- **Dry run:** logs the DtPlay command but doesn't start it.
- **Destination CSV file** and **Destination modulation settings:** used by destination buttons.

### Play buttons

Use **Presets → Playout**, or the **Play / Stop TS file** action.

| Option | Meaning |
|---|---|
| TS file | Pick from the library, or type a full path |
| Show the TS file name on the button | Text becomes the file name without `.ts` |
| Show playout status on the button | READY / STARTING / ERROR / `01:23/04:10`, with the background coloured |
| Status style | **Text line + background colour** (default) or **Graphic strip** (needs an Image layer on the button) |
| Centre frequency (MHz) | As the **receiver** sees it |
| Converter LO | None, 1870, 9200 or Manual. LO side and spectrum inversion follow automatically |
| Bandwidth / Output level / DVB-T settings | Modulation |

Example: 1435 MHz with the 1870 MHz LO → the DTU-215 plays 435 MHz, inverted.

### Source / destination

1. **Destination CSV:** `path,frequency_mhz,label` (label optional). The frequency is what the DTU-215 transmits. Row 1 is slot 1. The file is re-read automatically when saved.
2. **Source page:** **Presets → Sources** (one per library file). Pressing one selects it (amber). Pressing it again, or **Cancel**, clears it.
3. **Destination page:** **Presets → Destinations → Destination slot n**. Each shows `Path n` and turns blue when a source is selected. Pressing one plays the source at that row's frequency, then clears the selection.
4. **Page switching** needs two Companion triggers on the `armed` variable:
   - `armed = 1`, **On condition becoming true** → *Surface: Set to page* (your Stream Deck by name) → the destination page.
   - `armed = 1`, **On condition becoming false** → *Set to page* → the source page.

Destination messages: **BAD ROW** (frequency not valid), **CSV NOT FOUND**, **NO ACCESS**, **SET CSV** (no CSV set), **EMPTY** (no row for this slot).

### Feedbacks

- **Button label & playout status** (advanced): file name or path number plus live status on play, source and destination buttons. Every preset includes it; add it to buttons you build yourself.
- **Stream is playing**, **Stream is starting / stopping**, **Playout error**, **A source is selected**, **Playout state is…**

### Variables

`state`, `ts_file`, `ts_name`, `center_mhz`, `lo_mhz`, `lo_side`, `dtu_mhz`, `inverted`, `bandwidth_mhz`, `level_dbm`, `ts_rate`, `elapsed`, `position`, `duration`, `loop`, `armed`, `armed_source`, `armed_file`, `dest_count`, `dest_status`, `dest_<n>_path`, `dest_<n>_mhz`, `dest_<n>_label`, `onair_path`, `onair_label`, `library_count`, `library_status`, `last_error`, `command`.

### Notes

- Only one stream plays at a time. Pressing another play or destination button switches to it.
- A stream counts as playing once DtPlay has run for 1.5 s without an error. DtPlay quits immediately with a message if anything fails, and the message appears in the module log as `DtPlay says: …`.
- The position in the file is estimated from the file size and the DVB-T rate. DtPlay doesn't report it, so it can run about a second ahead.
- The file's mux rate should match the DVB-T rate shown in `ts_rate` (e.g. 16.086 Mbit/s for 16-QAM, 2/3, 1/32 at 8 MHz).
