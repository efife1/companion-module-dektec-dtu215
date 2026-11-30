// Drives the engine with a fake "DtPlay" (a small node script) to check start, switch, stop and failure handling.
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { DtPlayEngine } = require('../src/engine')

const FAKE = path.join(__dirname, 'fake-dtplay.js')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const job = (key, behaviour, extra = {}) => ({
	key,
	tsFile: key,
	exe: process.execPath,
	args: [FAKE, behaviour],
	commandLine: `fake ${behaviour}`,
	graceMs: 200,
	loop: true,
	...extra,
})

function makeEngine() {
	const logs = []
	const e = new DtPlayEngine({ log: (l, m) => logs.push(`${l}: ${m}`) })
	return { e, logs }
}

test('start -> playing -> switch -> stop', async () => {
	const { e } = makeEngine()
	await e.start(job('a', 'run'))
	assert.equal(e.state, 'starting')
	await sleep(350)
	assert.equal(e.state, 'playing')
	const firstPid = e.child.pid

	await e.start(job('b', 'run'))
	await sleep(350)
	assert.equal(e.state, 'playing')
	assert.equal(e.job.key, 'b')
	assert.notEqual(e.child.pid, firstPid)
	assert.ok(e.isPlaying('b'))
	assert.ok(!e.isPlaying('a'))

	await e.stop()
	assert.equal(e.state, 'idle')
	assert.equal(e.child, null)
	assert.equal(e.job, null)
})

test('immediate failure goes to error with DtPlay output', async () => {
	const { e } = makeEngine()
	await e.start(job('a', 'fail'))
	await sleep(400)
	assert.equal(e.state, 'error')
	assert.match(e.lastError, /code 3.*Device not found/)
	await e.stop()
	assert.equal(e.state, 'idle')
})

test('crash while looping restarts once, then errors', async () => {
	const { e, logs } = makeEngine()
	await e.start(job('a', 'crash-later'))
	await sleep(1500)
	assert.equal(e.state, 'error')
	assert.ok(logs.some((l) => l.includes('restarting once')))
	await e.stop()
})

test('dry run never spawns', async () => {
	const { e } = makeEngine()
	await e.start(job('a', 'run', { dryRun: true }))
	assert.equal(e.state, 'playing')
	assert.equal(e.child, null)
	await e.stop()
	assert.equal(e.state, 'idle')
})

test('double press cannot leave two processes', async () => {
	const { e } = makeEngine()
	await Promise.all([e.start(job('a', 'run')), e.start(job('b', 'run'))])
	await sleep(350)
	assert.equal(e.job.key, 'b')
	await e.stop()
	assert.equal(e.child, null)
})
