const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { scanTsLibrary } = require('../src/library')

function makeLibrary() {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tslib-'))
	for (const f of [
		'Cam2.ts',
		'cam10.ts',
		'Cam1.TS',
		'notes.txt',
		'Sports/Game.trp',
		'Sports/Deep/A/B/C/D/E/too-deep.ts',
		'.hidden/x.ts',
	]) {
		fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true })
		fs.writeFileSync(path.join(root, f), '')
	}
	return root
}

test('lists TS files, natural sort, subfolders, skips hidden and non-TS', () => {
	const root = makeLibrary()
	const { files, error } = scanTsLibrary(root)
	assert.equal(error, null)
	assert.deepEqual(files, ['Cam1.TS', 'Cam2.ts', 'cam10.ts', path.join('Sports', 'Game.trp')])
})

test('subfolders can be turned off', () => {
	const { files } = scanTsLibrary(makeLibrary(), { recursive: false })
	assert.deepEqual(files, ['Cam1.TS', 'Cam2.ts', 'cam10.ts'])
})

test('missing folder reports an error, blank folder is empty', () => {
	assert.match(scanTsLibrary('/no/such/folder').error, /folder not found/)
	assert.deepEqual(scanTsLibrary(''), { files: [], error: null, truncated: false })
})

test('caps the list', () => {
	const r = scanTsLibrary(makeLibrary(), { maxFiles: 2 })
	assert.equal(r.files.length, 2)
	assert.equal(r.truncated, true)
})
