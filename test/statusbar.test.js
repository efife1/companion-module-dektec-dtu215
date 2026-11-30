const test = require('node:test')
const assert = require('node:assert/strict')
const { renderStrip, playPosition, clock, STRIP_W, STRIP_H, COLORS } = require('../src/statusbar')

const px = (buf, x, y) => Array.from(buf.subarray((y * STRIP_W + x) * 3, (y * STRIP_W + x) * 3 + 3))

test('strip is 72x14 RGB with a proportional progress bar', () => {
	const b = renderStrip({ text: '01:23/05:00', progress: 0.5 })
	assert.equal(b.length, STRIP_W * STRIP_H * 3)
	assert.deepEqual(px(b, 2, 11), COLORS.green) // start of bar filled
	assert.deepEqual(px(b, 35, 11), COLORS.green) // just under half
	assert.deepEqual(px(b, 40, 11), COLORS.track) // past half: empty
	assert.deepEqual(px(b, 0, 0), COLORS.bg)
})

test('text pixels are drawn', () => {
	const b = renderStrip({ text: 'READY', progress: null, textColor: COLORS.grey })
	let lit = 0
	for (let y = 1; y < 8; y++) for (let x = 0; x < STRIP_W; x++) if (px(b, x, y)[0] === COLORS.grey[0]) lit++
	assert.ok(lit > 40)
})

test('position, duration and loop come from file size and TS rate', () => {
	// 30 MB file at 24.128 Mbit/s is ~9.95 s long
	const p = playPosition({ elapsedMs: 25000, fileBytes: 30e6, tsRate: 24128342 })
	assert.equal(p.loop, 3)
	assert.ok(Math.abs(p.duration - 9.947) < 0.01)
	assert.ok(Math.abs(p.position - (25 - 2 * p.duration)) < 0.01)
	assert.ok(p.progress > 0 && p.progress < 1)
	assert.equal(playPosition({ elapsedMs: 5000, fileBytes: null, tsRate: 1 }).progress, null)
})

test('clock formatting', () => {
	assert.equal(clock(0), '00:00')
	assert.equal(clock(83.9), '01:23')
	assert.equal(clock(3725), '1:02:05')
})
