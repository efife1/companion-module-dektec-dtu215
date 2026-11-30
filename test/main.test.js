// Loads src/main.js with a stubbed Companion runtime and presses buttons in dry-run mode.
const test = require('node:test')
const assert = require('node:assert/strict')
const Module = require('node:module')

// Swap runEntrypoint for a stub that hands us the instance class instead of connecting to Companion.
let Instance
const realLoad = Module._load
Module._load = function (request, ...rest) {
	const exp = realLoad.call(this, request, ...rest)
	if (request === '@companion-module/base') {
		return { ...exp, runEntrypoint: (cls) => (Instance = cls) }
	}
	return exp
}
require('../src/main')
Module._load = realLoad

function makeInstance() {
	const inst = Object.create(Instance.prototype)
	Object.defineProperty(inst, 'label', { value: 'dtu' })
	inst.logs = []
	inst.vars = {}
	inst.status = null
	inst.log = (l, m) => inst.logs.push(`${l}: ${m}`)
	inst.setActionDefinitions = (d) => (inst.actions = d)
	inst.setFeedbackDefinitions = (d) => (inst.feedbacks = d)
	inst.setVariableDefinitions = (d) => (inst.varDefs = d)
	inst.setPresetDefinitions = (d) => (inst.presets = d)
	inst.setVariableValues = (v) => Object.assign(inst.vars, v)
	inst.checkFeedbacks = () => {}
	inst.updateStatus = (s, m) => (inst.status = [s, m])
	return inst
}
const ctx = { parseVariablesInString: async (s) => s }

/** Decode the module's PNG (8-bit RGB, filter 0) back to raw pixels. */
function decodePng(b64) {
	const zlib = require('node:zlib')
	const png = Buffer.from(b64, 'base64')
	assert.equal(png.subarray(1, 4).toString(), 'PNG')
	let off = 8
	let width = 0
	let height = 0
	const idat = []
	while (off < png.length) {
		const len = png.readUInt32BE(off)
		const type = png.subarray(off + 4, off + 8).toString()
		const data = png.subarray(off + 8, off + 8 + len)
		if (type === 'IHDR') {
			width = data.readUInt32BE(0)
			height = data.readUInt32BE(4)
		}
		if (type === 'IDAT') idat.push(data)
		off += 12 + len
	}
	const raw = zlib.inflateSync(Buffer.concat(idat))
	const rgb = Buffer.alloc(width * height * 3)
	for (let y = 0; y < height; y++) raw.copy(rgb, y * width * 3, y * (width * 3 + 1) + 1, (y + 1) * (width * 3 + 1))
	return { width, height, rgb }
}

test('button press builds the right command and lights the feedback', async () => {
	const inst = makeInstance()
	await inst.init({ dryRun: true, tsFolder: 'D:\\Streams', dtplayPath: 'C:\\DekTec\\DtPlay.exe' })
	const preset = inst.presets.play_1435_1870
	const opts = { ...preset.steps[0].down[0].options, tsFile: 'Cam1.ts' }

	await inst.actions.play_toggle.callback({ options: opts }, ctx)
	assert.equal(inst.engine.state, 'playing')
	assert.equal(inst.vars.dtu_mhz, '435.000')
	assert.equal(inst.vars.center_mhz, '1435.000')
	assert.equal(inst.vars.lo_mhz, '1870')
	assert.equal(inst.vars.inverted, 'yes')
	assert.equal(inst.vars.level_dbm, '-50.0')
	assert.equal(inst.vars.ts_file, 'D:\\Streams\\Cam1.ts')
	assert.match(inst.vars.command, /-mf 435\.000 -mB 8 .* -ml -50\.0 .* -msi$/)

	const fb = { options: { tsFile: 'Cam1.ts', centerMHz: '1435.000' } }
	assert.equal(await inst.feedbacks.job_playing.callback(fb, ctx), true)
	assert.equal(
		await inst.feedbacks.job_playing.callback({ options: { tsFile: 'Other.ts', centerMHz: '' } }, ctx),
		false,
	)

	// pressing the same button again stops it
	await inst.actions.play_toggle.callback({ options: opts }, ctx)
	assert.equal(inst.engine.state, 'idle')
	await inst.destroy()
})

test('out-of-range button is refused and shows the error', async () => {
	const inst = makeInstance()
	await inst.init({ dryRun: true })
	const opts = { ...inst.presets.play_1435_1870.steps[0].down[0].options, centerMHz: '7050' }
	await inst.actions.play.callback({ options: opts }, ctx)
	assert.equal(inst.engine.state, 'error')
	assert.match(inst.vars.last_error, /outside the DTU-215 range/)
	assert.equal(inst.feedbacks.error.callback(), true)
	await inst.actions.stop.callback({ options: {} }, ctx)
	assert.equal(inst.engine.state, 'idle')
	await inst.destroy()
})

test('missing DtPlay.exe is reported as bad config', async () => {
	const inst = makeInstance()
	await inst.init({ dryRun: false, dtplayPath: 'C:\\nope\\DtPlay.exe' })
	assert.equal(inst.status[0], 'bad_config')
	await inst.destroy()
})

test('TS file dropdown is filled from the library folder', async () => {
	const fs = require('node:fs')
	const os = require('node:os')
	const path = require('node:path')
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tslib-'))
	fs.writeFileSync(path.join(root, 'Cam1.ts'), '')
	fs.mkdirSync(path.join(root, 'Sports'))
	fs.writeFileSync(path.join(root, 'Sports', 'Game.ts'), '')

	const inst = makeInstance()
	await inst.init({ dryRun: true, tsFolder: root })
	const opt = inst.actions.play_toggle.options.find((o) => o.id === 'tsFile')
	assert.equal(opt.type, 'dropdown')
	assert.equal(opt.allowCustom, true)
	assert.deepEqual(
		opt.choices.map((c) => c.id),
		['Cam1.ts', path.join('Sports', 'Game.ts')],
	)
	assert.equal(inst.presets.play_1435_1870.steps[0].down[0].options.tsFile, 'Cam1.ts')
	assert.equal(inst.vars.library_count, '2')

	// a new file shows up after a rescan
	fs.writeFileSync(path.join(root, 'Cam3.ts'), '')
	await inst.actions.rescan_library.callback({ options: {} }, ctx)
	assert.equal(inst.actions.play.options.find((o) => o.id === 'tsFile').choices.length, 3)

	// picking a library file plays its full path
	await inst.actions.play.callback(
		{ options: { ...inst.presets.play_1435_1870.steps[0].down[0].options, tsFile: path.join('Sports', 'Game.ts') } },
		ctx,
	)
	assert.equal(inst.engine.state, 'playing')
	assert.ok(inst.vars.ts_file.endsWith('Game.ts'))
	await inst.destroy()
})

test('button shows the file name and a status line that follows playout', async () => {
	const inst = makeInstance()
	let checked = []
	inst.checkFeedbacks = (...ids) => checked.push(...ids)
	await inst.init({ dryRun: true, tsFolder: 'D:\\Streams' })
	const opts = { ...inst.presets.play_1435_1870.steps[0].down[0].options, tsFile: 'Cam 1 - Tee.ts' }
	const action = { id: 'a1', controlId: 'bank:1', options: opts }
	const show = () => inst.feedbacks.button_display.callback({ controlId: 'bank:1', options: {} })

	await inst.actions.play_toggle.subscribe(action, ctx)
	assert.ok(checked.includes('button_display'))
	// default: name + status line in the text layer, no PNG (new Companion 5 buttons have no image layer)
	let s = show()
	assert.equal(s.text, 'Cam 1 - Tee\nREADY')
	assert.equal(s.png64, undefined)
	assert.equal(s.bgcolor, undefined)

	// playing: time line and green background
	await inst.actions.play_toggle.callback(action, ctx)
	assert.equal(inst.engine.state, 'playing')
	s = show()
	assert.match(s.text, /^Cam 1 - Tee\nON 00:0\d$/) // no file size in dry run -> elapsed time
	assert.equal(s.bgcolor, (0 << 16) | (150 << 8) | 0)

	// label off: top line falls back to the frequency
	await inst.actions.play_toggle.subscribe({ ...action, options: { ...opts, labelFromFile: false } }, ctx)
	assert.match(show().text, /^1435\.0 MHz\n/)

	// strip style: PNG pinned to the bottom, text left as the name only
	await inst.actions.play_toggle.subscribe({ ...action, options: { ...opts, statusStyle: 'strip' } }, ctx)
	s = show()
	assert.equal(s.text, 'Cam 1 - Tee')
	assert.equal(s.pngalignment, 'center:bottom')
	const img = decodePng(s.png64)
	assert.deepEqual([img.width, img.height], [72, 14])

	// status off and label off: feedback changes nothing
	await inst.actions.play_toggle.subscribe(
		{ ...action, options: { ...opts, labelFromFile: false, showStatus: false } },
		ctx,
	)
	assert.deepEqual(show(), {})

	// another control with no play action: nothing
	assert.deepEqual(inst.feedbacks.button_display.callback({ controlId: 'bank:2', options: {} }), {})

	// stop -> READY again; unsubscribe removes the button
	await inst.actions.play_toggle.subscribe(action, ctx)
	await inst.actions.play_toggle.callback(action, ctx)
	assert.equal(show().text, 'Cam 1 - Tee\nREADY')
	await inst.actions.play_toggle.unsubscribe(action, ctx)
	assert.deepEqual(show(), {})
	await inst.destroy()
})

test('a refused press shows ERROR on that button only', async () => {
	const inst = makeInstance()
	await inst.init({ dryRun: true })
	const base = inst.presets.play_1435_1870.steps[0].down[0].options
	const bad = { id: 'a1', controlId: 'bank:1', options: { ...base, tsFile: 'C:\\x\\Bad.ts', centerMHz: '7050' } }
	const good = { id: 'a2', controlId: 'bank:2', options: { ...base, tsFile: 'C:\\x\\Good.ts' } }
	await inst.actions.play.subscribe(bad, ctx)
	await inst.actions.play.subscribe(good, ctx)
	await inst.actions.play.callback(bad, ctx)
	assert.equal(inst.engine.state, 'error')
	assert.equal(inst.feedbacks.button_display.callback({ controlId: 'bank:1', options: {} }).text, 'Bad\nERROR')
	assert.equal(inst.feedbacks.button_display.callback({ controlId: 'bank:2', options: {} }).text, 'Good\nREADY')
	await inst.destroy()
})

test('source -> destination: select a file, press a destination, it plays at the CSV frequency', async () => {
	const fs = require('node:fs')
	const os = require('node:os')
	const path = require('node:path')
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dest-'))
	const csv = path.join(dir, 'dests.csv')
	fs.writeFileSync(csv, 'path,frequency_mhz,label\n1,435,1 Tee\n2,441,2 Tee\n3,1435,bad\n')

	const inst = makeInstance()
	await inst.init({ dryRun: true, tsFolder: 'D:\\Slates', destCsv: csv })
	assert.equal(inst.vars.dest_count, '3')
	assert.equal(inst.vars.armed, '0')
	assert.ok(inst.presets.dest_1 && inst.presets.dest_32 && inst.presets.source_cancel)

	const src = {
		id: 's1',
		actionId: 'source_select',
		controlId: 'src:1',
		options: { tsFile: 'Free8Sing.ts', showStatus: true },
	}
	const d2 = {
		id: 'd2',
		actionId: 'dest_take',
		controlId: 'dst:2',
		options: { slot: 2, keepArmed: false, showStatus: true },
	}
	const d3 = { id: 'd3', actionId: 'dest_take', controlId: 'dst:3', options: { slot: 3, showStatus: true } }
	const d9 = { id: 'd9', actionId: 'dest_take', controlId: 'dst:9', options: { slot: 9, showStatus: true } }
	for (const a of [src, d2, d3, d9]) await inst.actions[a.actionId].subscribe(a, ctx)
	const show = (id) => inst.feedbacks.button_display.callback({ controlId: id, options: {} })

	// before selecting: destinations show their CSV row, source shows its name
	assert.equal(show('dst:2').text, 'Path 2')
	assert.equal(show('dst:3').text, 'Path 3\nBAD ROW')
	assert.equal(show('dst:9').text, 'DEST 9\nEMPTY')
	assert.equal(inst.vars.dest_2_path, '2')
	assert.equal(inst.vars.dest_2_mhz, '441.000')
	assert.equal(inst.vars.dest_2_label, '2 Tee')
	assert.equal(inst.presets.dest_2.style.text, 'Path $(dtu:dest_2_path)')
	assert.equal(show('src:1').text, 'Free8Sing')

	// pressing a destination with nothing selected is refused
	await inst.actions.dest_take.callback(d2, ctx)
	assert.equal(inst.engine.state, 'error')
	assert.match(inst.vars.last_error, /no source selected/)

	// select the source: armed, amber, destinations turn blue
	await inst.actions.source_select.callback(src, ctx)
	assert.equal(inst.vars.armed, '1')
	assert.equal(inst.vars.armed_source, 'Free8Sing')
	assert.equal(show('src:1').text, 'Free8Sing\nSELECT DEST')
	assert.equal(inst.feedbacks.source_armed.callback(), true)
	assert.equal(show('dst:2').bgcolor, (0 << 16) | (70 << 8) | 160)

	// take destination 2: plays at 441 MHz, no LO, inverted per config default, then disarms
	await inst.actions.dest_take.callback(d2, ctx)
	assert.equal(inst.engine.state, 'playing')
	assert.equal(inst.vars.armed, '0')
	assert.match(inst.vars.command, /D:\\Slates\\Free8Sing\.ts.* -mf 441\.000 -mB 8 -mC QAM16 .* -ml -50\.0 .* -msi$/)
	assert.equal(inst.vars.onair_path, '2')
	assert.equal(inst.vars.onair_label, '2 Tee')
	assert.match(show('dst:2').text, /^Path 2\nON 00:0\d$/)
	assert.equal(show('src:1').text, 'Free8Sing\nON Path 2')

	// a bad row is refused and the stream keeps playing
	await inst.actions.source_select.callback(src, ctx)
	await inst.actions.dest_take.callback(d3, ctx)
	assert.match(inst.vars.last_error, /Path 3.*outside the DTU-215 range/)
	assert.equal(inst.vars.armed, '1')

	// pressing the selected source again clears it
	await inst.actions.source_select.callback(src, ctx)
	assert.equal(inst.vars.armed, '0')

	// editing the CSV is picked up without a restart
	fs.writeFileSync(csv, 'path,frequency_mhz,label\n1,435,1 Tee\n2,447,2 Tee moved\n')
	fs.utimesSync(csv, new Date(), new Date(Date.now() + 5000))
	inst.reloadDestinations(false)
	assert.equal(inst.vars.dest_count, '2')
	assert.equal(inst.vars.dest_2_mhz, '447.000')
	assert.equal(inst.vars.dest_2_label, '2 Tee moved')
	await inst.destroy()
})

test('destination slots explain themselves when there is no CSV', async () => {
	const inst = makeInstance()
	await inst.init({ dryRun: true })
	const d = { id: 'd1', actionId: 'dest_take', controlId: 'dst:1', options: { slot: 1, showStatus: true } }
	await inst.actions.dest_take.subscribe(d, ctx)
	assert.equal(inst.feedbacks.button_display.callback({ controlId: 'dst:1', options: {} }).text, 'DEST 1\nSET CSV')
	inst.config.destCsv = 'C:\\nope\\missing.csv'
	inst.reloadDestinations(true)
	assert.equal(
		inst.feedbacks.button_display.callback({ controlId: 'dst:1', options: {} }).text,
		'DEST 1\nCSV NOT FOUND',
	)
	await inst.destroy()
})

test('source shows the file name without .ts', async () => {
	const inst = makeInstance()
	await inst.init({ dryRun: true, tsFolder: 'D:\\Slates' })
	const src = {
		id: 's1',
		actionId: 'source_select',
		controlId: 'src:1',
		options: { tsFile: 'VisQu8single.ts', showStatus: true },
	}
	await inst.actions.source_select.subscribe(src, ctx)
	assert.equal(inst.feedbacks.button_display.callback({ controlId: 'src:1', options: {} }).text, 'VisQu8single')
	await inst.destroy()
})

test('a path pasted with quotes (Windows "Copy as path") still loads', async () => {
	const fs = require('node:fs')
	const os = require('node:os')
	const path = require('node:path')
	const csv = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'q-')), 'DTU215-destinations.csv')
	fs.writeFileSync(csv, 'path,frequency_mhz,label\r\n1,439.000,1.4 1 Red\r\n2,430.500,1.4 1 Blue\r\n\r\n')
	const inst = makeInstance()
	await inst.init({ dryRun: true, destCsv: `  "${csv}" ` })
	assert.equal(inst.vars.dest_count, '2')
	assert.equal(inst.vars.dest_1_mhz, '439.000')
	await inst.destroy()
})
