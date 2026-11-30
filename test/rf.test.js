const test = require('node:test')
const assert = require('node:assert/strict')
const { computeOutputFrequency, dvbtTsRate, buildDtPlayArgs, formatCommandLine } = require('../src/rf')

test('1435 MHz through the 1870 MHz LO plays at 435 MHz, inverted', () => {
	const r = computeOutputFrequency({ centerMHz: 1435, loMode: '1870' })
	assert.deepEqual(r, { ok: true, dtuMHz: 435, loMHz: 1870, side: 'high', inverted: true })
})

test('no LO plays the entered frequency, not inverted', () => {
	const r = computeOutputFrequency({ centerMHz: 578, loMode: 'none' })
	assert.deepEqual(r, { ok: true, dtuMHz: 578, loMHz: null, side: 'direct', inverted: false })
})

test('9200 MHz LO, high side', () => {
	const r = computeOutputFrequency({ centerMHz: 8500, loMode: '9200' })
	assert.equal(r.ok, true)
	assert.equal(r.dtuMHz, 700)
	assert.equal(r.inverted, true)
})

test('manual LO, low side, not inverted', () => {
	const r = computeOutputFrequency({ centerMHz: 2400, loMode: 'manual', loManualMHz: '2000' })
	assert.equal(r.ok, true)
	assert.equal(r.dtuMHz, 400)
	assert.equal(r.side, 'low')
	assert.equal(r.inverted, false)
})

test('forced inversion overrides auto', () => {
	assert.equal(computeOutputFrequency({ centerMHz: 1435, loMode: '1870', invert: 'off' }).inverted, false)
	assert.equal(computeOutputFrequency({ centerMHz: 578, loMode: 'none', invert: 'on' }).inverted, true)
})

test('decimals are kept to 1 kHz', () => {
	assert.equal(computeOutputFrequency({ centerMHz: '1434.75', loMode: '1870' }).dtuMHz, 435.25)
})

test('out-of-range results are refused', () => {
	const r = computeOutputFrequency({ centerMHz: 7050, loMode: '1870' }) // C-band path with the L-band LO
	assert.equal(r.ok, false)
	assert.match(r.error, /outside the DTU-215 range/)
	assert.equal(computeOutputFrequency({ centerMHz: 1435, loMode: 'none' }).ok, false)
	assert.equal(computeOutputFrequency({ centerMHz: 'abc', loMode: 'none' }).ok, false)
	assert.equal(computeOutputFrequency({ centerMHz: 1435, loMode: 'manual', loManualMHz: '' }).ok, false)
})

test('DVB-T rates match the published tables', () => {
	// EN 300 744 Table 17 (8 MHz): 64-QAM 2/3 1/32 = 24.128 Mbit/s, 64-QAM 3/4 1/32 = 27.144, QPSK 1/2 1/4 = 4.976
	assert.equal(Math.round(dvbtTsRate(8, 'QAM64', '2/3', '1/32') / 1000), 24128)
	assert.equal(Math.round(dvbtTsRate(8, 'QAM64', '3/4', '1/32') / 1000), 27144)
	assert.equal(Math.round(dvbtTsRate(8, 'QPSK', '1/2', '1/4') / 1000), 4976)
	// scales with bandwidth: 6 MHz is 6/8 of the 8 MHz rate
	assert.equal(Math.round(dvbtTsRate(6, 'QAM64', '2/3', '1/32') / 1000), 18096)
})

const cfg = { deviceNumber: 1, levelMin: -50, levelMax: -15 }
const baseJob = {
	tsFile: 'C:\\Streams\\Cam 1.ts',
	centerMHz: 1435,
	loMode: '1870',
	loSide: 'auto',
	invert: 'auto',
	bandwidthMHz: 8,
	levelDbm: -50,
	loop: true,
	constellation: 'QAM64',
	codeRate: '2/3',
	guard: '1/32',
	fft: '8k',
	rateMode: 'auto',
}

test('DtPlay arguments for the 1 Tee example', () => {
	const b = buildDtPlayArgs(baseJob, cfg)
	assert.equal(b.ok, true)
	assert.deepEqual(b.args, [
		'C:\\Streams\\Cam 1.ts',
		'-t',
		'215',
		'-n',
		'1',
		'-mt',
		'DVBT',
		'-mf',
		'435.000',
		'-mB',
		'8',
		'-mC',
		'QAM64',
		'-mc',
		'2/3',
		'-mG',
		'1/32',
		'-mT',
		'8k',
		'-ml',
		'-50.0',
		'-r',
		'24128342',
		'-l',
		'0',
		'-msi',
	])
	assert.ok(
		formatCommandLine('C:\\DekTec\\DtPlay.exe', b.args).startsWith(
			'C:\\DekTec\\DtPlay.exe "C:\\Streams\\Cam 1.ts" -t 215',
		),
	)
})

test('level limits are enforced', () => {
	assert.equal(buildDtPlayArgs({ ...baseJob, levelDbm: -10 }, cfg).ok, false)
	assert.equal(buildDtPlayArgs({ ...baseJob, levelDbm: -51 }, cfg).ok, false)
})

test('manual TS rate and single pass', () => {
	const b = buildDtPlayArgs({ ...baseJob, rateMode: 'manual', tsRateBps: '19392658', loop: false }, cfg)
	assert.equal(b.ok, true)
	assert.equal(b.args[b.args.indexOf('-r') + 1], '19392658')
	assert.equal(b.args[b.args.indexOf('-l') + 1], '1')
})
