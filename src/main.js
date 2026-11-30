const fs = require('node:fs')
const path = require('node:path')
const { InstanceBase, InstanceStatus, runEntrypoint, combineRgb } = require('@companion-module/base')

const { DEFAULT_CONFIG, getConfigFields } = require('./config')
const { getActionDefinitions } = require('./actions')
const { getFeedbackDefinitions } = require('./feedbacks')
const { getPresetDefinitions } = require('./presets')
const { VARIABLES, variableValues } = require('./variables')
const { DtPlayEngine } = require('./engine')
const { buildDtPlayArgs, formatCommandLine } = require('./rf')
const { scanTsLibrary } = require('./library')
const { renderStrip, playPosition, clock, COLORS, STRIP_W, STRIP_H } = require('./statusbar')
const { encodePngRgb } = require('./png')
const { loadDestinations, csvMtime, pathLabel } = require('./destinations')
const UpgradeScripts = require('./upgrades')

/**
 * fs.existsSync that survives Companion's Node permission model.
 * Returns true/false, or null when the module is not allowed to look (missing "filesystem" permission).
 */
function fileExists(p) {
	try {
		return fs.existsSync(p)
	} catch (e) {
		if (e && e.code === 'ERR_ACCESS_DENIED') return null
		throw e
	}
}

/** File size in bytes, or null if it cannot be read (progress then falls back to elapsed time). */
function fileSize(p) {
	try {
		return fs.statSync(p).size
	} catch {
		return null
	}
}

/**
 * Tidy a path typed or pasted into the connection settings. Windows "Copy as path" wraps it in quotes,
 * which would otherwise become part of the file name.
 */
function cleanPath(p) {
	return String(p ?? '')
		.trim()
		.replace(/^["']+|["']+$/g, '')
		.trim()
}

function cleanConfig(config) {
	const c = { ...DEFAULT_CONFIG, ...config }
	c.dtplayPath = cleanPath(c.dtplayPath)
	c.tsFolder = cleanPath(c.tsFolder)
	c.destCsv = cleanPath(c.destCsv)
	return c
}

class DtuInstance extends InstanceBase {
	async init(config) {
		this.config = cleanConfig(config)
		this.lastCommand = ''

		this.library = { files: [], error: null, truncated: false, key: '' }
		this.buttons = new Map() // action instance id -> { controlId, key, name, labelFromFile, showStatus }
		this.errorKey = null // job key of the last press that failed
		this.armed = null // { tsFile, name } of the source waiting for a destination
		this.dest = { rows: [], warnings: [], error: null, mtimeMs: null, file: null }

		this.engine = new DtPlayEngine({ log: (level, msg) => this.log(level, msg) })
		this.engine.on('change', () => this.refresh())

		this.setVariableDefinitions(VARIABLES)
		this.reloadDestinations(true)
		this.rescanLibrary(true)

		// Re-read the destination CSV whenever it is saved.
		this.destTimer = setInterval(() => this.reloadDestinations(false), 3000)

		// Pick up files added to the library folder without needing a restart.
		this.libraryTimer = setInterval(() => this.rescanLibrary(false), 30000)

		this.elapsedTimer = setInterval(() => {
			if (this.engine.state === 'playing') {
				this.setVariableValues(variableValues(this.engine.snapshot(), this.lastCommand))
				this.checkFeedbacks('button_display')
			}
		}, 1000)

		this.updateArmedVariables()
		this.checkSetup()
		this.refresh()
	}

	async destroy() {
		clearInterval(this.elapsedTimer)
		clearInterval(this.libraryTimer)
		clearInterval(this.destTimer)
		if (this.engine) await this.engine.destroy()
	}

	async configUpdated(config) {
		this.config = cleanConfig(config)
		this.reloadDestinations(true)
		this.rescanLibrary(true)
		this.checkSetup()
	}

	/**
	 * Load the destination CSV if it changed (or `force`). Presets are rebuilt only when the number of rows changes,
	 * since destination buttons look their row up live by slot number.
	 */
	reloadDestinations(force) {
		const file = this.config.destCsv || ''
		const mtime = file ? csvMtime(file) : null
		if (!force && file === this.dest.file && mtime === this.dest.mtimeMs) return
		const before = this.dest.rows.length
		const d = loadDestinations(file)
		this.dest = { ...d, file, mtimeMs: mtime }
		if (d.error) this.log('warn', d.error)
		else if (file) this.log('info', `Destinations: ${d.rows.length} row(s) from ${file}`)
		for (const w of d.warnings) this.log('warn', `Destination CSV: ${w}`)
		if (!force && before !== d.rows.length) this.setPresetDefinitions(getPresetDefinitions(this))
		this.defineSlotVariables()
		const slotValues = {}
		for (let n = 1; n <= this.slotCount(); n++) {
			const r = d.rows[n - 1]
			slotValues[`dest_${n}_path`] = r ? r.path : ''
			slotValues[`dest_${n}_mhz`] = r && r.mhz !== null ? r.mhz.toFixed(3) : ''
			slotValues[`dest_${n}_label`] = r ? r.label : ''
		}
		this.setVariableValues({
			...slotValues,
			dest_count: String(d.rows.length),
			dest_status: d.error ? d.error : file ? `${d.rows.length} destination(s)` : 'Destination CSV not set',
		})
		this.checkFeedbacks('button_display', 'source_armed')
	}

	/** Number of destination slots: the configured count, or more if the CSV is longer. */
	slotCount() {
		return Math.max(Number(this.config.destSlots) || 32, this.dest.rows.length)
	}

	/** Variables dest_<n>_path / _mhz / _label, so a hand-built button can show a slot with $(…) text. */
	defineSlotVariables() {
		const n = this.slotCount()
		if (n === this.definedSlots) return
		this.definedSlots = n
		const defs = [...VARIABLES]
		for (let i = 1; i <= n; i++) {
			defs.push({ variableId: `dest_${i}_path`, name: `Destination ${i}: path number` })
			defs.push({ variableId: `dest_${i}_mhz`, name: `Destination ${i}: frequency (MHz)` })
			defs.push({ variableId: `dest_${i}_label`, name: `Destination ${i}: label` })
		}
		this.setVariableDefinitions(defs)
	}

	/** Arm a source: the next destination press plays it. Pressing the armed source again disarms it. */
	armSource(tsFile) {
		if (!tsFile) return this.refuse('Source button has no TS file set')
		if (this.armed && this.armed.tsFile.toLowerCase() === tsFile.toLowerCase()) return this.disarm()
		this.armed = { tsFile, name: path.win32.basename(tsFile).replace(/\.[^.]+$/, '') }
		this.log('info', `Source armed: ${this.armed.name}`)
		this.updateArmedVariables()
	}

	disarm() {
		if (!this.armed) return
		this.log('info', `Source cleared: ${this.armed.name}`)
		this.armed = null
		this.updateArmedVariables()
	}

	updateArmedVariables() {
		this.setVariableValues({
			armed: this.armed ? '1' : '0',
			armed_source: this.armed ? this.armed.name : '',
			armed_file: this.armed ? this.armed.tsFile : '',
		})
		this.checkFeedbacks()
	}

	/** Play the armed source to destination slot `slot` (1-based row of the CSV). */
	async takeDestination(slot, { keepArmed = false } = {}) {
		const row = this.dest.rows[slot - 1]
		if (!this.armed) return this.refuse(`Destination ${slot}: no source selected. Press a source button first.`)
		if (!row) return this.refuse(`Destination ${slot}: the destination CSV has no row ${slot}`)
		if (row.error) return this.refuse(`Destination ${slot} (${pathLabel(row.path)}): ${row.error}`)
		const c = this.config
		const job = {
			tsFile: this.armed.tsFile,
			centerMHz: row.mhz,
			loMode: 'none',
			loSide: 'auto',
			invert: c.destInvert ? 'on' : 'off',
			bandwidthMHz: Number(c.destBandwidth),
			levelDbm: Number(c.destLevelDbm),
			loop: c.destLoop !== false,
			constellation: c.destConstellation,
			codeRate: c.destCodeRate,
			guard: c.destGuard,
			fft: c.destFft,
			rateMode: 'auto',
			destSlot: slot,
			destPath: row.path,
			destLabel: row.label,
		}
		const started = await this.startJob(job, { toggle: false })
		if (started && !keepArmed) this.disarm()
	}

	/** The key that identifies a stream: same file + same centre frequency = same button state. */
	jobKey(tsFile, centerMHz) {
		return `${String(tsFile).toLowerCase()}|${Number(centerMHz).toFixed(3)}`
	}

	/**
	 * Called by Companion whenever a Play, Source or Destination action is added to a button or its options are
	 * edited, so the "Button label & playout status" feedback knows what the button does before it is pressed.
	 */
	async registerButton(action, context) {
		const o = action.options || {}
		const common = {
			controlId: action.controlId,
			labelFromFile: o.labelFromFile !== false,
			showStatus: o.showStatus !== false,
			statusStyle: o.statusStyle === 'strip' ? 'strip' : 'text',
		}
		if (action.actionId === 'dest_take') {
			this.buttons.set(action.id, { ...common, role: 'dest', slot: Number(o.slot) || 1 })
		} else {
			const tsFile = this.resolveTsPath(await context.parseVariablesInString(String(o.tsFile ?? '')))
			const name = tsFile ? path.win32.basename(tsFile).replace(/\.[^.]+$/, '') : ''
			if (action.actionId === 'source_select') {
				this.buttons.set(action.id, { ...common, role: 'source', tsFile, name })
			} else {
				const centerMHz = Number(await context.parseVariablesInString(String(o.centerMHz ?? '')))
				this.buttons.set(action.id, {
					...common,
					role: 'play',
					key: this.jobKey(tsFile, centerMHz),
					name,
					centerMHz,
				})
			}
		}
		this.checkFeedbacks('button_display')
	}

	unregisterButton(action) {
		this.buttons.delete(action.id)
		this.checkFeedbacks('button_display')
	}

	/** Style for the "Button label & playout status" feedback on one button. */
	buttonDisplay(controlId) {
		let info
		for (const b of this.buttons.values()) if (b.controlId === controlId) info = b
		if (!info) return {}
		if (info.role === 'source') return this.sourceDisplay(info)
		if (info.role === 'dest') return this.destDisplay(info)

		const style = {}
		if (info.labelFromFile && info.name) style.text = info.name
		if (!info.showStatus) return style

		const st = this.statusFor(info)

		if (info.statusStyle === 'strip') {
			// Graphic strip, sent as a PNG pinned to the bottom. Companion 5 shows a feedback PNG only on a button
			// that has an Image layer (new buttons have just background + text), so this is opt-in.
			style.png64 = encodePngRgb(renderStrip(st.strip), STRIP_W, STRIP_H).toString('base64')
			style.pngalignment = 'center:bottom'
			return style
		}

		// Text line under the name, plus background colour: both map onto layers every Companion button has.
		const title = info.labelFromFile && info.name ? info.name : `${Number(info.centerMHz).toFixed(1)} MHz`
		style.text = `${title}\n${st.line}`
		if (st.bgcolor !== undefined) style.bgcolor = st.bgcolor
		if (st.color !== undefined) style.color = st.color
		return style
	}

	/** Source button: file name; amber while armed, green while this file is on air. */
	sourceDisplay(info) {
		const e = this.engine
		const style = { text: info.name || '(no file)' }
		if (!info.showStatus) return style
		const armed = this.armed && info.tsFile && this.armed.tsFile.toLowerCase() === info.tsFile.toLowerCase()
		const onAir =
			e.job && info.tsFile && e.job.tsFile.toLowerCase() === info.tsFile.toLowerCase() && e.state === 'playing'
		if (armed) {
			style.text += '\nSELECT DEST'
			style.bgcolor = combineRgb(200, 150, 0)
			style.color = combineRgb(0, 0, 0)
		} else if (onAir) {
			style.text += `\nON ${e.job.destPath !== undefined ? pathLabel(e.job.destPath) : 'AIR'}`
			style.bgcolor = combineRgb(0, 150, 0)
			style.color = combineRgb(255, 255, 255)
		}
		return style
	}

	/** Destination button: its CSV row (path, frequency, label) and what is playing on it. */
	destDisplay(info) {
		const row = this.dest.rows[info.slot - 1]
		if (!row) {
			// Never leave the key blank: say which slot it is and why it has nothing to play.
			const err = this.dest.error || ''
			const why = !err
				? this.config.destCsv
					? 'EMPTY'
					: 'SET CSV'
				: /not found/.test(err)
					? 'CSV NOT FOUND'
					: /no file access/.test(err)
						? 'NO ACCESS'
						: 'NO CSV'
			return { text: `DEST ${info.slot}\n${why}`, bgcolor: combineRgb(40, 40, 40), color: combineRgb(160, 160, 160) }
		}
		// The key shows the path number; status lines are added only while it is starting, on air or failed.
		const lines = [pathLabel(row.path)]
		if (row.error) {
			lines.push('BAD ROW')
			return { text: lines.join('\n'), bgcolor: combineRgb(90, 0, 0), color: combineRgb(255, 255, 255) }
		}
		const style = {}
		if (info.showStatus) {
			const e = this.engine
			const mine = e.job && e.job.destSlot === info.slot && e.job.centerMHz === row.mhz
			if (mine && e.state === 'playing') {
				const p = playPosition({
					elapsedMs: Date.now() - (e.startedAt || Date.now()),
					fileBytes: e.job.fileBytes,
					tsRate: e.job.tsRate,
				})
				lines.push(p.duration !== null ? `${clock(p.position)}/${clock(p.duration)}` : `ON ${clock(p.elapsed)}`)
				style.bgcolor = combineRgb(0, 150, 0)
				style.color = combineRgb(255, 255, 255)
			} else if (mine && (e.state === 'starting' || e.state === 'stopping')) {
				lines.push(e.state === 'starting' ? 'STARTING' : 'STOPPING')
				style.bgcolor = combineRgb(200, 150, 0)
				style.color = combineRgb(0, 0, 0)
			} else if (mine && e.state === 'error') {
				lines.push('ERROR')
				style.bgcolor = combineRgb(180, 0, 0)
				style.color = combineRgb(255, 255, 255)
			} else if (this.armed) {
				style.bgcolor = combineRgb(0, 70, 160) // ready to take
				style.color = combineRgb(255, 255, 255)
			}
		}
		style.text = lines.join('\n')
		return style
	}

	/** Playout status of one button, in both text and strip form. */
	statusFor(info) {
		const e = this.engine
		const mine = e.job && e.job.key === info.key
		if (mine && e.state === 'playing') {
			const p = playPosition({
				elapsedMs: Date.now() - (e.startedAt || Date.now()),
				fileBytes: e.job.fileBytes,
				tsRate: e.job.tsRate,
			})
			const t = p.duration !== null ? `${clock(p.position)}/${clock(p.duration)}` : `ON ${clock(p.elapsed)}`
			return {
				line: p.loop > 1 ? `${t} #${p.loop}` : t,
				bgcolor: combineRgb(0, 150, 0),
				color: combineRgb(255, 255, 255),
				strip: { text: t.length <= 12 ? t : `ON ${clock(p.elapsed)}`, progress: p.progress, accent: COLORS.green },
			}
		}
		if (mine && (e.state === 'starting' || e.state === 'stopping')) {
			const word = e.state === 'starting' ? 'STARTING' : 'STOPPING'
			return {
				line: word,
				bgcolor: combineRgb(200, 150, 0),
				color: combineRgb(0, 0, 0),
				strip: { text: word, progress: null, textColor: COLORS.amber },
			}
		}
		if (e.state === 'error' && (mine || this.errorKey === info.key)) {
			return {
				line: 'ERROR',
				bgcolor: combineRgb(180, 0, 0),
				color: combineRgb(255, 255, 255),
				strip: { text: 'ERROR', progress: null, textColor: COLORS.red },
			}
		}
		return { line: 'READY', strip: { text: 'READY', progress: null, textColor: COLORS.grey } }
	}

	/** Dropdown choices for the TS file option: relative paths inside the library folder. */
	tsFileChoices() {
		return this.library.files.map((f) => ({ id: f, label: f }))
	}

	/**
	 * Re-read the TS library folder. Action/feedback/preset definitions are only re-sent when the file list
	 * actually changed (or `force`), so the periodic scan does not churn Companion's UI.
	 */
	rescanLibrary(force) {
		const scan = scanTsLibrary(this.config.tsFolder, { recursive: this.config.tsRecursive !== false })
		const key = `${this.config.tsFolder}|${scan.error}|${scan.files.join('\n')}`
		const changed = key !== this.library.key
		if (scan.error && (changed || force)) this.log('warn', scan.error)
		if (scan.truncated && changed)
			this.log('warn', 'TS library has more than 2000 files; only the first 2000 are listed')
		if (changed && !scan.error)
			this.log('info', `TS library: ${scan.files.length} file(s) in ${this.config.tsFolder || '(not set)'}`)
		this.library = { ...scan, key }
		if (changed || force) {
			this.setActionDefinitions(getActionDefinitions(this))
			this.setFeedbackDefinitions(getFeedbackDefinitions(this))
			this.setPresetDefinitions(getPresetDefinitions(this))
		}
		this.setVariableValues({
			library_count: String(scan.files.length),
			library_status: scan.error
				? scan.error
				: this.config.tsFolder
					? `${scan.files.length} file(s)`
					: 'TS library folder not set',
		})
	}

	getConfigFields() {
		return getConfigFields()
	}

	checkSetup() {
		if (this.config.dryRun) {
			this.updateStatus(InstanceStatus.Ok, 'Dry run')
			return
		}
		const found = this.config.dtplayPath ? fileExists(this.config.dtplayPath) : false
		if (found === false) {
			this.updateStatus(InstanceStatus.BadConfig, `DtPlay.exe not found at ${this.config.dtplayPath || '(blank)'}`)
			return
		}
		if (found === null) {
			this.log('warn', 'Companion did not allow file access, so DtPlay.exe could not be checked')
			this.updateStatus(InstanceStatus.UnknownWarning, 'Cannot check DtPlay.exe (no file access)')
			return
		}
		this.updateStatus(InstanceStatus.Ok)
	}

	refresh() {
		this.setVariableValues(variableValues(this.engine.snapshot(), this.lastCommand))
		if (this.engine.state === 'playing' || this.engine.state === 'starting') this.errorKey = null
		this.checkFeedbacks()
	}

	/** File name inside the library folder, or a full path, to a full Windows path. */
	resolveTsPath(p) {
		const s = String(p || '')
			.trim()
			.replace(/^"(.*)"$/, '$1')
		if (!s) return ''
		if (path.win32.isAbsolute(s) || !this.config.tsFolder) return path.win32.normalize(s)
		return path.win32.join(this.config.tsFolder, s)
	}

	/** Report a refused button press the same way as a DtPlay failure, so the error feedback lights up. */
	refuse(msg, key = null) {
		this.log('error', msg)
		this.errorKey = key
		this.engine.lastError = msg
		this.engine.state = this.engine.child ? this.engine.state : 'error'
		this.refresh()
	}

	async playFromOptions(o, context, { toggle }) {
		const parse = async (s) => (await context.parseVariablesInString(String(s ?? ''))).trim()

		const tsFile = this.resolveTsPath(await parse(o.tsFile))
		const centerMHz = Number(await parse(o.centerMHz))
		const loManualMHz = await parse(o.loManualMHz)

		const job = {
			tsFile,
			centerMHz,
			loMode: o.loMode,
			loManualMHz,
			loSide: o.loMode === 'none' ? 'auto' : o.loSide,
			invert: o.invert,
			bandwidthMHz: Number(o.bandwidth),
			levelDbm: Number(o.levelDbm),
			loop: !!o.loop,
			constellation: o.constellation || 'QAM64',
			codeRate: o.codeRate || '2/3',
			guard: o.guard || '1/32',
			fft: o.fft || '8k',
			rateMode: o.rateMode || 'auto',
			tsRateBps: o.tsRateBps,
		}

		await this.startJob(job, { toggle })
	}

	/**
	 * Validate a job, build the DtPlay command and start it. Returns true when DtPlay was started (or toggled off).
	 */
	async startJob(job, { toggle }) {
		const tsFile = job.tsFile
		const cfg = {
			deviceNumber: this.config.deviceNumber,
			levelMin: Number(this.config.levelMin),
			levelMax: Number(this.config.levelMax),
		}
		job.key = this.jobKey(tsFile, job.centerMHz)
		const built = buildDtPlayArgs(job, cfg)
		if (!built.ok) {
			this.refuse(built.error, job.key)
			return false
		}

		if (toggle && this.engine.isPlaying(job.key)) {
			await this.engine.stop()
			return true
		}

		if (!this.config.dryRun) {
			if (fileExists(this.config.dtplayPath) === false) {
				this.refuse(`DtPlay.exe not found at ${this.config.dtplayPath}`, job.key)
				return false
			}
			if (fileExists(tsFile) === false) {
				this.refuse(`TS file not found: ${tsFile}`, job.key)
				return false
			}
		}

		job.rf = built.rf
		job.tsRate = built.tsRate
		job.fileBytes = fileSize(tsFile)
		job.durationS = job.fileBytes ? (job.fileBytes * 8) / job.tsRate : null
		job.exe = this.config.dtplayPath
		job.args = built.args
		job.commandLine = formatCommandLine(this.config.dtplayPath, built.args)
		job.dryRun = !!this.config.dryRun
		job.graceMs = Number(this.config.graceMs) || 1500
		this.lastCommand = job.commandLine

		await this.engine.start(job)
		return true
	}
}

runEntrypoint(DtuInstance, UpgradeScripts)
