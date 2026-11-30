// Draws the playout status strip shown along the bottom of a button: one line of tiny text plus a progress bar.
// Companion 1.x feedbacks can return a raw RGB image buffer, so this renders pixels directly (no canvas dependency).

const STRIP_W = 72
const STRIP_H = 14

// 5x7 bitmap font. Each glyph is 7 rows of 5 bits ('1' = lit).
// prettier-ignore
const FONT = {
	' ': ['00000','00000','00000','00000','00000','00000','00000'],
	'0': ['01110','10001','10011','10101','11001','10001','01110'],
	'1': ['00100','01100','00100','00100','00100','00100','01110'],
	'2': ['01110','10001','00001','00010','00100','01000','11111'],
	'3': ['11110','00001','00001','01110','00001','00001','11110'],
	'4': ['00010','00110','01010','10010','11111','00010','00010'],
	'5': ['11111','10000','11110','00001','00001','10001','01110'],
	'6': ['00110','01000','10000','11110','10001','10001','01110'],
	'7': ['11111','00001','00010','00100','01000','01000','01000'],
	'8': ['01110','10001','10001','01110','10001','10001','01110'],
	'9': ['01110','10001','10001','01111','00001','00010','01100'],
	'A': ['01110','10001','10001','11111','10001','10001','10001'],
	'B': ['11110','10001','10001','11110','10001','10001','11110'],
	'C': ['01110','10001','10000','10000','10000','10001','01110'],
	'D': ['11100','10010','10001','10001','10001','10010','11100'],
	'E': ['11111','10000','10000','11110','10000','10000','11111'],
	'F': ['11111','10000','10000','11110','10000','10000','10000'],
	'G': ['01110','10001','10000','10111','10001','10001','01111'],
	'H': ['10001','10001','10001','11111','10001','10001','10001'],
	'I': ['01110','00100','00100','00100','00100','00100','01110'],
	'J': ['00111','00010','00010','00010','00010','10010','01100'],
	'K': ['10001','10010','10100','11000','10100','10010','10001'],
	'L': ['10000','10000','10000','10000','10000','10000','11111'],
	'M': ['10001','11011','10101','10101','10001','10001','10001'],
	'N': ['10001','10001','11001','10101','10011','10001','10001'],
	'O': ['01110','10001','10001','10001','10001','10001','01110'],
	'P': ['11110','10001','10001','11110','10000','10000','10000'],
	'Q': ['01110','10001','10001','10001','10101','10010','01101'],
	'R': ['11110','10001','10001','11110','10100','10010','10001'],
	'S': ['01111','10000','10000','01110','00001','00001','11110'],
	'T': ['11111','00100','00100','00100','00100','00100','00100'],
	'U': ['10001','10001','10001','10001','10001','10001','01110'],
	'V': ['10001','10001','10001','10001','10001','01010','00100'],
	'W': ['10001','10001','10001','10101','10101','10101','01010'],
	'X': ['10001','10001','01010','00100','01010','10001','10001'],
	'Y': ['10001','10001','10001','01010','00100','00100','00100'],
	'Z': ['11111','00001','00010','00100','01000','10000','11111'],
	':': ['00000','01100','01100','00000','01100','01100','00000'],
	'/': ['00000','00001','00010','00100','01000','10000','00000'],
	'.': ['00000','00000','00000','00000','00000','01100','01100'],
	'-': ['00000','00000','00000','11111','00000','00000','00000'],
	'>': ['01000','01100','01110','01111','01110','01100','01000'],
	'#': ['00000','11011','11011','00000','11011','11011','00000'],
}

const COLORS = {
	bg: [20, 20, 20],
	track: [60, 60, 60],
	text: [235, 235, 235],
	green: [0, 200, 60],
	amber: [230, 170, 0],
	red: [220, 30, 30],
	grey: [130, 130, 130],
}

/**
 * @param {object} p
 * @param {string} p.text            up to 12 characters (A-Z, 0-9, : / . - > #); others render as blanks
 * @param {number|null} [p.progress] 0..1 fills the bar; null draws an empty track
 * @param {number[]} [p.accent]      bar fill colour [r,g,b]
 * @param {number[]} [p.textColor]
 * @returns {Buffer} RGB, STRIP_W x STRIP_H
 */
function renderStrip({ text, progress = null, accent = COLORS.green, textColor = COLORS.text }) {
	const buf = Buffer.alloc(STRIP_W * STRIP_H * 3)
	const put = (x, y, c) => {
		if (x < 0 || y < 0 || x >= STRIP_W || y >= STRIP_H) return
		const i = (y * STRIP_W + x) * 3
		buf[i] = c[0]
		buf[i + 1] = c[1]
		buf[i + 2] = c[2]
	}
	for (let y = 0; y < STRIP_H; y++) for (let x = 0; x < STRIP_W; x++) put(x, y, COLORS.bg)

	const s = String(text || '')
		.toUpperCase()
		.slice(0, 12)
	const textW = s.length * 6 - 1
	let x0 = Math.max(0, Math.floor((STRIP_W - textW) / 2))
	for (const ch of s) {
		const g = FONT[ch] || FONT[' ']
		for (let row = 0; row < 7; row++) {
			for (let col = 0; col < 5; col++) if (g[row][col] === '1') put(x0 + col, 1 + row, textColor)
		}
		x0 += 6
	}

	// progress bar: rows 10-12, 2 px side margins
	const barX = 2
	const barW = STRIP_W - 4
	for (let y = 10; y <= 12; y++) for (let x = barX; x < barX + barW; x++) put(x, y, COLORS.track)
	if (progress !== null && Number.isFinite(progress)) {
		const fill = Math.round(Math.min(1, Math.max(0, progress)) * barW)
		for (let y = 10; y <= 12; y++) for (let x = barX; x < barX + fill; x++) put(x, y, accent)
	}
	return buf
}

/** mm:ss, or h:mm:ss past an hour */
function clock(sec) {
	if (!Number.isFinite(sec) || sec < 0) sec = 0
	sec = Math.floor(sec)
	const h = Math.floor(sec / 3600)
	const m = Math.floor((sec % 3600) / 60)
	const s = sec % 60
	const pad = (n) => String(n).padStart(2, '0')
	return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

/**
 * Work out where playout is in the file. DtPlay reports no position, so this is estimated from the time on air,
 * the file size and the TS rate. Startup buffering makes it run up to about a second ahead.
 */
function playPosition({ elapsedMs, fileBytes, tsRate }) {
	const elapsed = Math.max(0, elapsedMs / 1000)
	if (!fileBytes || !tsRate) return { elapsed, duration: null, position: null, loop: null, progress: null }
	const duration = (fileBytes * 8) / tsRate
	if (!(duration > 0)) return { elapsed, duration: null, position: null, loop: null, progress: null }
	const loop = Math.floor(elapsed / duration) + 1
	const position = elapsed % duration
	return { elapsed, duration, position, loop, progress: position / duration }
}

module.exports = { renderStrip, playPosition, clock, COLORS, STRIP_W, STRIP_H, FONT }
