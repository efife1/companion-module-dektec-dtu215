const VARIABLES = [
	{ variableId: 'state', name: 'Playout state (idle, starting, playing, stopping, error)' },
	{ variableId: 'ts_file', name: 'Playing TS file (full path)' },
	{ variableId: 'ts_name', name: 'Playing TS file name' },
	{ variableId: 'center_mhz', name: 'Centre frequency entered (MHz)' },
	{ variableId: 'lo_mhz', name: 'Converter LO (MHz, blank if none)' },
	{ variableId: 'lo_side', name: 'LO side (direct, high, low)' },
	{ variableId: 'dtu_mhz', name: 'Frequency the DTU-215 is playing (MHz)' },
	{ variableId: 'inverted', name: 'Spectrum inverted (yes/no)' },
	{ variableId: 'bandwidth_mhz', name: 'Bandwidth (MHz)' },
	{ variableId: 'level_dbm', name: 'Output level (dBm)' },
	{ variableId: 'ts_rate', name: 'TS rate (bit/s)' },
	{ variableId: 'elapsed', name: 'Time on air (hh:mm:ss)' },
	{ variableId: 'position', name: 'Estimated position in the file (mm:ss)' },
	{ variableId: 'duration', name: 'File duration at the TS rate (mm:ss)' },
	{ variableId: 'loop', name: 'Current pass through the file (1, 2, 3 …)' },
	{ variableId: 'last_error', name: 'Last error message' },
	{ variableId: 'command', name: 'Last DtPlay command line' },
	{ variableId: 'library_count', name: 'Number of TS files in the library folder' },
	{ variableId: 'armed', name: 'A source is selected and waiting for a destination (1/0)' },
	{ variableId: 'armed_source', name: 'Selected source name' },
	{ variableId: 'armed_file', name: 'Selected source file' },
	{ variableId: 'dest_count', name: 'Number of rows in the destination CSV' },
	{ variableId: 'dest_status', name: 'Destination CSV status' },
	{ variableId: 'onair_path', name: 'Destination path now on air' },
	{ variableId: 'onair_label', name: 'Destination label now on air' },
	{ variableId: 'library_status', name: 'TS library status' },
]

function formatElapsed(ms) {
	if (!ms || ms < 0) return '00:00:00'
	const s = Math.floor(ms / 1000)
	const pad = (n) => String(n).padStart(2, '0')
	return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

const { playPosition, clock } = require('./statusbar')

function variableValues(snapshot, lastCommand) {
	const job = snapshot.job
	const on = snapshot.state === 'playing' || snapshot.state === 'starting'
	return {
		state: snapshot.state,
		ts_file: job ? job.tsFile : '',
		ts_name: job ? job.tsFile.split(/[\\/]/).pop() : '',
		center_mhz: job ? job.centerMHz.toFixed(3) : '',
		lo_mhz: job && job.rf.loMHz !== null ? String(job.rf.loMHz) : '',
		lo_side: job ? job.rf.side : '',
		dtu_mhz: job ? job.rf.dtuMHz.toFixed(3) : '',
		inverted: job ? (job.rf.inverted ? 'yes' : 'no') : '',
		bandwidth_mhz: job ? String(job.bandwidthMHz) : '',
		level_dbm: job ? job.levelDbm.toFixed(1) : '',
		ts_rate: job ? String(job.tsRate) : '',
		elapsed: on && snapshot.startedAt ? formatElapsed(Date.now() - snapshot.startedAt) : '00:00:00',
		...positionValues(snapshot),
		onair_path: job && on && job.destPath !== undefined ? String(job.destPath) : '',
		onair_label: job && on && job.destPath !== undefined ? job.destLabel || '' : '',
		last_error: snapshot.lastError || '',
		command: lastCommand || '',
	}
}

function positionValues(snapshot) {
	const job = snapshot.job
	if (!job || snapshot.state !== 'playing' || !snapshot.startedAt) {
		return { position: '', duration: job && job.durationS ? clock(job.durationS) : '', loop: '' }
	}
	const p = playPosition({ elapsedMs: Date.now() - snapshot.startedAt, fileBytes: job.fileBytes, tsRate: job.tsRate })
	return {
		position: p.position === null ? '' : clock(p.position),
		duration: p.duration === null ? '' : clock(p.duration),
		loop: p.loop === null ? '' : String(p.loop),
	}
}

module.exports = { VARIABLES, variableValues, formatElapsed }
