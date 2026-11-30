// Destination template: a CSV of receive paths and the frequency the DTU-215 should modulate for each.
//
//   path,frequency_mhz,label
//   1,435.000,1 Tee
//   2,441.000,2 Tee
//
// The header row is optional. Columns may be separated by commas, semicolons or tabs. Lines starting with # are
// comments. Row order is the slot order on the destination page (slot 1 = first data row).
const fs = require('node:fs')
const { DTU215_MIN_MHZ, DTU215_MAX_MHZ } = require('./rf')

function splitLine(line, sep) {
	const out = []
	let cur = ''
	let q = false
	for (let i = 0; i < line.length; i++) {
		const ch = line[i]
		if (q) {
			if (ch === '"' && line[i + 1] === '"') {
				cur += '"'
				i++
			} else if (ch === '"') q = false
			else cur += ch
		} else if (ch === '"') q = true
		else if (ch === sep) {
			out.push(cur.trim())
			cur = ''
		} else cur += ch
	}
	out.push(cur.trim())
	return out
}

/**
 * Parse destination CSV text.
 * @returns {{rows: {slot: number, path: string, mhz: number|null, label: string, error: string|null}[], warnings: string[]}}
 */
function parseDestinationsCsv(text) {
	const rows = []
	const warnings = []
	const lines = String(text || '')
		.replace(/^﻿/, '') // Excel BOM
		.split(/\r?\n/)
	const firstData = lines.find((l) => l.trim() && !l.trim().startsWith('#')) || ''
	const sep = firstData.includes('\t') ? '\t' : firstData.includes(';') && !firstData.includes(',') ? ';' : ','

	let colPath = 0
	let colMhz = 1
	let colLabel = 2
	let headerSeen = false

	lines.forEach((raw, i) => {
		const line = raw.trim()
		if (!line || line.startsWith('#')) return
		const cells = splitLine(line, sep)

		if (!headerSeen && rows.length === 0 && !/\d/.test(cells[1] ?? '')) {
			// header row: find columns by name, so they can be in any order
			headerSeen = true
			const find = (re) => cells.findIndex((c) => re.test(c))
			const p = find(/path|dest|receiver|rx/i)
			const f = find(/freq|mhz/i)
			const l = find(/label|name|desc/i)
			if (p >= 0) colPath = p
			if (f >= 0) colMhz = f
			colLabel = l >= 0 ? l : -1
			return
		}

		const path = (cells[colPath] ?? '').trim()
		const freqText = (cells[colMhz] ?? '').replace(/mhz/i, '').trim()
		const label = colLabel >= 0 ? (cells[colLabel] ?? '').trim() : ''
		const mhz = Number(freqText)
		let error = null
		if (!path) error = 'no path number'
		else if (!freqText || !Number.isFinite(mhz)) error = `frequency "${cells[colMhz] ?? ''}" is not a number`
		else if (mhz < DTU215_MIN_MHZ || mhz > DTU215_MAX_MHZ)
			error = `${mhz} MHz is outside the DTU-215 range (${DTU215_MIN_MHZ}-${DTU215_MAX_MHZ} MHz)`
		if (error) warnings.push(`Line ${i + 1}: ${error}`)
		rows.push({
			slot: rows.length + 1,
			path,
			mhz: Number.isFinite(mhz) ? Math.round(mhz * 1000) / 1000 : null,
			label,
			error,
		})
	})
	return { rows, warnings }
}

/**
 * Read the destination CSV from disk.
 * @returns {{rows: object[], warnings: string[], error: string|null, mtimeMs: number|null}}
 */
function loadDestinations(file) {
	if (!file) return { rows: [], warnings: [], error: null, mtimeMs: null }
	try {
		const st = fs.statSync(file)
		const parsed = parseDestinationsCsv(fs.readFileSync(file, 'utf8'))
		return { ...parsed, error: null, mtimeMs: st.mtimeMs }
	} catch (e) {
		const why =
			e && e.code === 'ENOENT' ? 'file not found' : e && e.code === 'ERR_ACCESS_DENIED' ? 'no file access' : e.message
		return { rows: [], warnings: [], error: `Cannot read destination CSV ${file}: ${why}`, mtimeMs: null }
	}
}

/** mtime of the CSV, or null; used to reload only when the file changed. */
function csvMtime(file) {
	try {
		return fs.statSync(file).mtimeMs
	} catch {
		return null
	}
}

/** Text for a destination button: "Path 1" for numeric paths, otherwise the path as written. */
function pathLabel(path) {
	return /^\d+$/.test(String(path)) ? `Path ${path}` : String(path)
}

module.exports = { parseDestinationsCsv, loadDestinations, csvMtime, pathLabel }
