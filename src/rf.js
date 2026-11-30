// RF maths and DtPlay command-line building. Pure functions, no Companion dependencies, unit-tested in test/rf.test.js.

/** DTU-215 RF output range (datasheet: fully agile 36 to 1002 MHz). */
const DTU215_MIN_MHZ = 36
const DTU215_MAX_MHZ = 1002

/** Fixed LO presets offered in the UI. 'none' = no converter, DTU plays the entered frequency directly. */
const LO_PRESETS = {
	none: null,
	1870: 1870,
	9200: 9200,
}

const BANDWIDTHS = [5, 6, 7, 8]
const CONSTELLATIONS = { QPSK: 2, QAM16: 4, QAM64: 6 }
const CODE_RATES = { '1/2': 1 / 2, '2/3': 2 / 3, '3/4': 3 / 4, '5/6': 5 / 6, '7/8': 7 / 8 }
const GUARD_INTERVALS = { '1/4': 1 / 4, '1/8': 1 / 8, '1/16': 1 / 16, '1/32': 1 / 32 }
const FFT_MODES = ['2k', '8k']

function round3(n) {
	return Math.round(n * 1000) / 1000
}

/**
 * Work out what frequency the DTU-215 must play so that, after the external converter, the receiver sees `centerMHz`.
 *
 * @param {object} p
 * @param {number} p.centerMHz      Receive (channel centre) frequency the user entered, e.g. 1435
 * @param {string} p.loMode         'none' | '1870' | '9200' | 'manual'
 * @param {number} [p.loManualMHz]  LO when loMode = 'manual'
 * @param {string} [p.loSide]       'auto' | 'high' | 'low'. high: DTU = LO - RF (LO above signal). low: DTU = RF - LO.
 * @param {string} [p.invert]       'auto' | 'on' | 'off'. auto = invert when the converter LO is above the signal.
 * @returns {{ok: true, dtuMHz: number, loMHz: number|null, side: string, inverted: boolean} | {ok: false, error: string}}
 */
function computeOutputFrequency({ centerMHz, loMode = 'none', loManualMHz, loSide = 'auto', invert = 'auto' }) {
	const rf = Number(centerMHz)
	if (!Number.isFinite(rf) || rf <= 0)
		return { ok: false, error: `Centre frequency "${centerMHz}" is not a valid number of MHz` }

	let lo
	if (loMode === 'manual') {
		lo = Number(loManualMHz)
		if (!Number.isFinite(lo) || lo <= 0)
			return { ok: false, error: `Manual LO "${loManualMHz}" is not a valid number of MHz` }
	} else if (Object.prototype.hasOwnProperty.call(LO_PRESETS, String(loMode))) {
		lo = LO_PRESETS[String(loMode)]
	} else {
		return { ok: false, error: `Unknown LO mode "${loMode}"` }
	}

	let dtu
	let side
	if (lo === null) {
		dtu = rf
		side = 'direct'
	} else {
		side = loSide === 'auto' ? (lo > rf ? 'high' : 'low') : loSide
		if (side === 'high') dtu = lo - rf
		else if (side === 'low') dtu = rf - lo
		else return { ok: false, error: `Unknown LO side "${loSide}"` }
	}
	dtu = round3(dtu)

	if (dtu < DTU215_MIN_MHZ || dtu > DTU215_MAX_MHZ) {
		const how = lo === null ? `${rf} MHz` : `${side}-side LO ${lo} MHz with ${rf} MHz gives ${dtu} MHz, which`
		return {
			ok: false,
			error: `${how} is outside the DTU-215 range (${DTU215_MIN_MHZ}-${DTU215_MAX_MHZ} MHz)`,
		}
	}

	let inverted
	if (invert === 'on') inverted = true
	else if (invert === 'off') inverted = false
	else inverted = side === 'high'

	return { ok: true, dtuMHz: dtu, loMHz: lo, side, inverted }
}

/**
 * DVB-T useful bit rate (EN 300 744 / TR 101 190). Independent of 2k/8k mode.
 * Rate = 188/204 * dataCarriers * bitsPerCarrier * codeRate / (Tu * (1 + guard)), with Tu scaled by bandwidth.
 */
function dvbtTsRate(bandwidthMHz, constellation, codeRate, guard) {
	const bw = Number(bandwidthMHz)
	const bits = CONSTELLATIONS[constellation]
	const cr = CODE_RATES[codeRate]
	const gi = GUARD_INTERVALS[guard]
	if (!BANDWIDTHS.includes(bw) || !bits || !cr || !gi) return null
	const elementaryPeriodS = 7 / (8 * bw) / 1e6 // 7/64 us for 8 MHz
	const tuS = 8192 * elementaryPeriodS // 8k useful symbol duration
	const dataCarriers = 6048 // 8k
	const rate = ((188 / 204) * dataCarriers * bits * cr) / (tuS * (1 + gi))
	return Math.round(rate)
}

/**
 * Build the DtPlay argument list for a DVB-T job on a DTU-215.
 * @returns {{ok: true, args: string[], tsRate: number, rf: object} | {ok: false, error: string}}
 */
function buildDtPlayArgs(job, cfg) {
	const rf = computeOutputFrequency(job)
	if (!rf.ok) return rf

	const level = Number(job.levelDbm)
	if (!Number.isFinite(level)) return { ok: false, error: `Output level "${job.levelDbm}" is not a number` }
	if (level < cfg.levelMin || level > cfg.levelMax) {
		return {
			ok: false,
			error: `Output level ${level} dBm is outside the allowed range ${cfg.levelMin} to ${cfg.levelMax} dBm`,
		}
	}

	const bw = Number(job.bandwidthMHz)
	if (!BANDWIDTHS.includes(bw))
		return { ok: false, error: `Bandwidth ${job.bandwidthMHz} MHz is not one of 5, 6, 7, 8` }
	if (!FFT_MODES.includes(job.fft)) return { ok: false, error: `FFT mode "${job.fft}" is not 2k or 8k` }

	let tsRate
	if (job.rateMode === 'manual') {
		tsRate = Math.round(Number(job.tsRateBps))
		if (!Number.isFinite(tsRate) || tsRate <= 0)
			return { ok: false, error: `TS rate "${job.tsRateBps}" is not a valid bit rate` }
	} else {
		tsRate = dvbtTsRate(bw, job.constellation, job.codeRate, job.guard)
		if (!tsRate) return { ok: false, error: 'Invalid DVB-T constellation / code rate / guard interval' }
	}

	if (!job.tsFile) return { ok: false, error: 'No .ts file set' }

	const args = [
		job.tsFile, // DtPlay requires the play file as the first argument
		'-t',
		'215',
		'-n',
		String(cfg.deviceNumber),
		'-mt',
		'DVBT',
		'-mf',
		rf.dtuMHz.toFixed(3),
		'-mB',
		String(bw),
		'-mC',
		job.constellation,
		'-mc',
		job.codeRate,
		'-mG',
		job.guard,
		'-mT',
		job.fft,
		'-ml',
		level.toFixed(1),
		'-r',
		String(tsRate),
		'-l',
		job.loop ? '0' : '1',
	]
	if (rf.inverted) args.push('-msi')
	return { ok: true, args, tsRate, rf }
}

/** Human-readable command line, for logs and the `command` variable. */
function formatCommandLine(exe, args) {
	return [exe, ...args].map((a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)).join(' ')
}

module.exports = {
	DTU215_MIN_MHZ,
	DTU215_MAX_MHZ,
	LO_PRESETS,
	BANDWIDTHS,
	CONSTELLATIONS,
	CODE_RATES,
	GUARD_INTERVALS,
	FFT_MODES,
	computeOutputFrequency,
	dvbtTsRate,
	buildDtPlayArgs,
	formatCommandLine,
}
