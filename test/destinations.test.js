const test = require('node:test')
const assert = require('node:assert/strict')
const { parseDestinationsCsv, pathLabel } = require('../src/destinations')

test('header, labels, decimals, comments and blank lines', () => {
	const { rows, warnings } = parseDestinationsCsv(
		'\uFEFFpath,frequency_mhz,label\n# comment\n1,435,1 Tee\n\n2,441.25 MHz,"Tee, east"\n',
	)
	assert.deepEqual(warnings, [])
	assert.deepEqual(
		rows.map((r) => [r.slot, r.path, r.mhz, r.label, r.error]),
		[
			[1, '1', 435, '1 Tee', null],
			[2, '2', 441.25, 'Tee, east', null],
		],
	)
})

test('no header, semicolons, and columns found by name in any order', () => {
	assert.deepEqual(
		parseDestinationsCsv('5;600\n6;606').rows.map((r) => [r.path, r.mhz]),
		[
			['5', 600],
			['6', 606],
		],
	)
	const r = parseDestinationsCsv('Label,MHz,Path\nWest,500,7').rows[0]
	assert.deepEqual([r.path, r.mhz, r.label], ['7', 500, 'West'])
})

test('bad rows are kept (so slots stay aligned) but flagged', () => {
	const { rows, warnings } = parseDestinationsCsv('path,frequency_mhz\n1,1435\n2,abc\n3,500')
	assert.equal(rows.length, 3)
	assert.match(rows[0].error, /outside the DTU-215 range/)
	assert.match(rows[1].error, /not a number/)
	assert.equal(rows[2].error, null)
	assert.equal(warnings.length, 2)
})

test('path labels', () => {
	assert.equal(pathLabel('3'), 'Path 3')
	assert.equal(pathLabel('RX-A'), 'RX-A')
})
