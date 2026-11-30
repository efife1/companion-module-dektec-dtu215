# Changelog

## 0.5.3: 2026-11-30
- Documentation: README, setup guide, design notes, help page and example CSV.
- Option label "Show playout status on the button".

## 0.5.2
- Paths in the connection settings may include surrounding quotes or spaces (Windows *Copy as path*).
- Destination buttons say why they can't play: *CSV NOT FOUND*, *NO ACCESS*, *SET CSV*, *EMPTY*.

## 0.5.1
- Destination buttons show the path number. Source buttons show the file name without `.ts`.
- New `dest_<n>_path`, `dest_<n>_mhz` and `dest_<n>_label` variables. Destination presets use them in their base text.

## 0.5.0
- **Source / destination workflow:** *Source: select TS file*, *Source: clear selection*, *Destination: play selected source*, *Reload destination CSV*.
- Destination template CSV (`path, frequency_mhz, label`), re-read automatically when saved.
- Destination modulation settings in the connection settings.
- `armed`, `armed_source`, `armed_file`, `dest_count`, `dest_status`, `onair_path` and `onair_label` variables, plus an *A source is selected* feedback.
- Source and destination presets.

## 0.4.0
- Status shown as a text line plus background colour by default, which works on every Companion 5 button. The graphic strip is optional and needs an Image layer.

## 0.3.x
- Button label from the TS file name, and a playout status strip (position/duration, loop count).
- 0.3.1: DtPlay output is logged at info level, with a confirmation line once playout is running.
- 0.3.2 / 0.3.3: status strip placement and PNG rendering for Companion 5.

## 0.2.0
- TS file drop-down filled from a library folder (with subfolders), plus a *Rescan TS library* action.

## 0.1.1
- Declares Companion's `child-process` and `filesystem` permissions. This fixes the "Access to this API has been restricted" start-up crash.

## 0.1.0
- First version: Play, Play/Stop and Stop actions using DtPlay. DVB-T 5/6/7/8 MHz, converter LO (1870 / 9200 / manual) with automatic spectrum inversion, output level limits, dry run.
