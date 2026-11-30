// Runs DtPlay.exe as a child process and tracks playout state.
// One DTU-215 has one RF output, so only one job can play at a time: starting a new job stops the current one first.

const { EventEmitter } = require('node:events')
const { spawn, execFile } = require('node:child_process')

const STATES = ['idle', 'starting', 'playing', 'stopping', 'error']

class DtPlayEngine extends EventEmitter {
	/**
	 * @param {object} opts
	 * @param {(level: string, msg: string) => void} opts.log
	 */
	constructor({ log }) {
		super()
		this.log = log
		this.state = 'idle'
		this.job = null
		this.lastError = ''
		this.output = [] // last lines of DtPlay output
		this.startedAt = null
		this.child = null
		this._graceTimer = null
		this._queue = Promise.resolve()
		this._restartedOnce = false
	}

	_setState(state, extra = {}) {
		this.state = state
		Object.assign(this, extra)
		this.emit('change', this.snapshot())
	}

	snapshot() {
		return {
			state: this.state,
			job: this.job,
			lastError: this.lastError,
			startedAt: this.startedAt,
			pid: this.child ? this.child.pid : null,
		}
	}

	isPlaying(key) {
		return (this.state === 'playing' || this.state === 'starting') && this.job && (!key || this.job.key === key)
	}

	/** Serialise start/stop requests so double presses can never start two DtPlay processes. */
	_enqueue(fn) {
		this._queue = this._queue.then(fn, fn).catch((e) => this.log('error', `Engine: ${e?.message ?? e}`))
		return this._queue
	}

	/**
	 * @param {object} job  { key, exe, args, commandLine, dryRun, graceMs, ...display fields }
	 */
	start(job) {
		return this._enqueue(async () => {
			await this._stopInternal()
			this._restartedOnce = false
			this._spawn(job)
		})
	}

	stop() {
		return this._enqueue(() => this._stopInternal())
	}

	_spawn(job) {
		this.output = []
		this.lastError = ''
		this.job = job
		this._setState('starting', { startedAt: Date.now() })
		this.log('info', `Starting: ${job.commandLine}`)

		if (job.dryRun) {
			this.log('warn', 'Dry run is on: DtPlay was NOT started')
			this._setState('playing')
			return
		}

		let child
		try {
			child = spawn(job.exe, job.args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
		} catch (e) {
			this._fail(`Could not start DtPlay: ${e.message}`)
			return
		}
		this.child = child

		const onData = (buf) => {
			for (const line of buf.toString().split(/\r?\n/)) {
				const t = line.trim()
				if (!t) continue
				this.output.push(t)
				if (this.output.length > 30) this.output.shift()
				this.log('info', `DtPlay says: ${t}`)
			}
		}
		child.stdout.on('data', onData)
		child.stderr.on('data', onData)

		child.on('error', (e) => {
			if (this.child !== child) return
			this.child = null
			this._fail(`DtPlay error: ${e.message}`)
		})

		child.on('exit', (code, signal) => {
			if (this.child !== child) return // an old process we already replaced
			this.child = null
			clearTimeout(this._graceTimer)
			if (this.state === 'stopping') return // _stopInternal resolves this

			const tail = this.output.slice(-3).join(' | ')
			if (this.state === 'playing' && job.loop && !this._restartedOnce) {
				this._restartedOnce = true
				this.log('warn', `DtPlay exited unexpectedly (code ${code ?? signal}); restarting once. ${tail}`)
				this._spawn(job)
				return
			}
			if (this.state === 'playing' && !job.loop && code === 0) {
				this.log('info', 'Playout finished (single pass)')
				this._setState('idle', { job: null, startedAt: null })
				return
			}
			this._fail(`DtPlay exited (code ${code ?? signal})${tail ? ': ' + tail : ''}`)
		})

		// DtPlay has no "I'm running" message we can rely on across versions, so treat it as playing if it
		// is still alive after the grace period.
		this._graceTimer = setTimeout(() => {
			if (this.child === child && this.state === 'starting') {
				this.log(
					'info',
					`DtPlay is running (pid ${child.pid}) after ${job.graceMs ?? 1500} ms with no error: DTU-215 attached and playing`,
				)
				this._setState('playing')
			}
		}, job.graceMs ?? 1500)
	}

	_fail(msg) {
		this.log('error', msg)
		this._setState('error', { lastError: msg })
	}

	async _stopInternal() {
		clearTimeout(this._graceTimer)
		const child = this.child
		if (!child) {
			if (this.state !== 'idle' && this.state !== 'error') this._setState('idle', { job: null, startedAt: null })
			else if (this.state === 'error') this._setState('idle', { job: null, startedAt: null })
			return
		}
		this._setState('stopping')
		const exited = new Promise((resolve) => child.once('exit', resolve))
		try {
			child.kill() // TerminateProcess on Windows
		} catch {
			/* already gone */
		}
		const timedOut = await Promise.race([exited.then(() => false), sleep(3000).then(() => true)])
		if (timedOut && process.platform === 'win32' && child.pid) {
			this.log('warn', `DtPlay (pid ${child.pid}) did not exit; forcing with taskkill`)
			await new Promise((resolve) => execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], () => resolve()))
			await Promise.race([exited, sleep(2000)])
		}
		this.child = null
		this.log('info', 'Stopped')
		this._setState('idle', { job: null, startedAt: null })
	}

	async destroy() {
		await this.stop()
		this.removeAllListeners()
	}
}

function sleep(ms) {
	return new Promise((r) => setTimeout(r, ms))
}

module.exports = { DtPlayEngine, STATES }
