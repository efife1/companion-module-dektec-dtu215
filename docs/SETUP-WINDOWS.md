# Setup guide (Windows)

This guide covers installing the DTU-215 driver and DtPlay, adding the module to Companion, building play, source and destination buttons, and switching Stream Deck pages automatically.

## 1. DekTec driver

1. **Unplug the DTU-215**, then run DekTec's `DtuInstall.exe` as an administrator.
2. Plug the DTU-215 in. Windows finishes installing the driver.
3. Check that the **left LED is steady green**. Orange means the driver isn't installed properly; flashing red or off means a USB problem.
4. Optional check: DekTec **StreamXpress** should list `1: MOD (DTU-215)` as an adapter.

> Only one program can use the DTU-215 at a time. **Close StreamXpress** before playing from Companion, or DtPlay will fail.

## 2. DtPlay

1. Download **DtPlay** from DekTec's SDK downloads page (tested with v4.19.2).
2. Unzip it. `DtPlay.exe` is one self-contained program with nothing to install. A good location is `C:\Program Files\DekTec\DtPlay\`, which needs administrator approval to copy into, or anywhere else you prefer.
3. Optional test in Command Prompt:
   ```
   "C:\Program Files\DekTec\DtPlay\DtPlay.exe" -?
   ```

## 3. Add the module to Companion

**As a developer module** (how it's set up today):

1. In the Companion launcher, set the **Developer modules** path, for example `C:\CompanionDev\modules`.
2. Copy the `companion-module-dektec-dtu215` folder from the release zip into it, so that `C:\CompanionDev\modules\companion-module-dektec-dtu215\companion\manifest.json` exists.
3. Restart Companion.

**Or import the package:** *Modules → Import module package* → choose `dektec-dtu215-<version>.tgz`.

Then go to **Connections → Add connection** and choose **DekTec DTU-215**. Companion warns that the module runs other programs. That's expected, because it has to start DtPlay.

## 4. Connection settings

| Setting | What to enter |
|---|---|
| **Full path to DtPlay.exe** | e.g. `C:\Program Files\DekTec\DtPlay\DtPlay.exe`. Quotes from *Copy as path* are fine |
| **DTU-215 device number** | `1` with one DTU-215 connected |
| **TS library folder** | Folder holding your `.ts` files, e.g. `C:\Users\…\Desktop\Slates` |
| **Include subfolders** | List files in subfolders too |
| **Lowest / highest allowed output level** | Safety limits; buttons outside them are refused (default −50 to −15 dBm) |
| **Start-up grace period** | How long DtPlay must run without error to count as playing (default 1500 ms) |
| **Dry run** | Logs the DtPlay command without starting it. Useful for building buttons without the hardware |
| **Destination CSV file** | Full path to the destination template (section 6) |
| **Destination slots offered as presets** | How many destination presets to offer (default 32, or more if the CSV is longer) |
| **Destination output level, bandwidth, spectrum inversion, loop, DVB-T settings** | Modulation used by every destination button |

The status should be **OK**. *DtPlay.exe not found* means the path is wrong.

## 5. Play buttons (one file, one frequency)

Use **Presets → Playout → CAM 1**, or add **Play / Stop TS file** to a button.

| Option | Meaning |
|---|---|
| TS file | Pick from the library drop-down, or type a full path |
| Show the TS file name on the button | Button text becomes the file name without `.ts` |
| Show playout status on the button | Adds READY / STARTING / ERROR / `01:23/04:10` and colours the background |
| Status style | **Text line + background colour** (works on every button) or **Graphic strip** (needs an Image layer on the button) |
| Centre frequency (MHz) | The frequency the **receiver** sees, e.g. 1435.000 |
| Converter LO | None, 1870, 9200 or Manual |
| LO side | Auto picks high side (DTU = LO − centre) when the LO is above the centre frequency |
| Spectrum inversion | Auto inverts for a high-side LO |
| Bandwidth | 5, 6, 7 or 8 MHz |
| Output level | Default −50 dBm |
| DVB-T settings | Constellation, code rate, guard interval, FFT, TS rate (auto) |

Example: centre **1435 MHz** with the **1870 MHz** LO → the DTU-215 plays **435 MHz**, spectrum inverted.

## 6. Source / destination workflow

### 6.1 Destination CSV

```csv
path,frequency_mhz,label
1,439.000,1.4 1 Red
2,430.500,1.4 1 Blue
```

- `frequency_mhz` is what the DTU-215 transmits. No LO maths is applied.
- Row order is slot order. The header row is optional, and the columns can be in any order if the header names them.
- Commas, semicolons or tabs all work. Lines starting with `#` are ignored.
- The module re-reads the file automatically within a few seconds of it being saved.

Set **Destination CSV file** in the connection settings to its full path.

### 6.2 Build the pages

1. **Source page** (e.g. page 3): drag in **Presets → Sources**. There is one source per file in the TS library. Add **Cancel selected source** if you like.
2. **Destination page** (e.g. page 4): drag in **Presets → Destinations → Destination slot 1, 2, 3…**. Each slot shows `Path n` from the CSV. Add a **Cancel selected source** button here too.

What each button shows:

| Button | Normal | Selected / ready | On air | Problem |
|---|---|---|---|---|
| Source | file name | amber, *SELECT DEST* | green, *ON Path n* | n/a |
| Destination | `Path n` | blue | green, time through the file | *BAD ROW*, *CSV NOT FOUND*, *NO ACCESS*, *SET CSV*, *EMPTY* |

### 6.3 Switch pages automatically

A module can't change Stream Deck pages, so Companion does it with two **triggers**. Set up both once, under **Triggers → Add trigger**:

**Trigger "DTU-215 Source/Destination"** (go to the destination page):

| Tab | Setting |
|---|---|
| Conditions | *Internal: Variable: Check value* → Variable **DTU-215:armed**, Operation **=**, Value **1** |
| Events | **On condition becoming true** |
| Actions | *Internal: Surface: Set to page* → Surface/group **your Stream Deck by name** → Page **4** |

**Trigger "DTU-215 Back to Sources"** (return to the source page):

| Tab | Setting |
|---|---|
| Conditions | Same: **DTU-215:armed = 1** |
| Events | **On condition becoming false** |
| Actions | *Surface: Set to page* → your Stream Deck → Page **3** |

Turn both triggers **on** with the toggle next to each name.

Things to watch for:
- In a trigger, choose the Stream Deck **by name**. *Current surface* doesn't work in a trigger, because nothing pressed it.
- If you copy the first trigger to make the second, **change its event to "becoming false"**. If both say "becoming true", they fire together and cancel each other out.
- Alternatively, skip the triggers and add *Surface: Set to page* actions directly to the source and destination buttons, using *Current surface*. Don't do both.

## 7. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Connection status *DtPlay.exe not found* | Fix **Full path to DtPlay.exe** |
| Button goes red, `last_error` says *TS file not found* | Pick the file again from the drop-down, or check the full path |
| Button red, DtPlay error in the log | Read `DtPlay says: …` in the module log. Common causes: StreamXpress has the DTU-215 open; the DTU-215 is unplugged; a bad modulation setting |
| Button text doesn't change | The button needs the **Button label & playout status** feedback. Presets include it |
| Status strip not visible (Graphic strip style) | Companion 5 buttons have no Image layer by default. Use the **Text line** style, or add an Image layer on the button's Style tab |
| Destinations show *CSV NOT FOUND* | Fix **Destination CSV file** |
| Destination press does nothing | No source selected (press a source first), or the row is *BAD ROW* |
| Page doesn't switch after selecting a source | Check the triggers: enabled, condition `armed = 1`, events "becoming true" / "becoming false", Stream Deck chosen by name |
| Receivers don't lock | Check the DVB-T settings, the spectrum inversion setting, the frequency and the output level against what the receivers expect |

**Confirming playout.** DtPlay has no status query. It exits immediately with an error if anything fails. The module log shows `Starting: …` with the full command, then either `DtPlay is running (pid …) … DTU-215 attached and playing` or DtPlay's error. You can also paste the `command` variable into Command Prompt to see DtPlay's full startup report.
