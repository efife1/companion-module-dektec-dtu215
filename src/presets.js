const { combineRgb } = require('@companion-module/base')

const WHITE = combineRgb(255, 255, 255)
const BLACK = combineRgb(0, 0, 0)

function getPresetDefinitions(self) {
	const v = (id) => `$(${self.label}:${id})`
	const firstFile = self.library && self.library.files.length ? self.library.files[0] : ''

	const playButton = (name, tsFile, centerMHz, loMode) => ({
		type: 'button',
		category: 'Playout',
		name,
		style: {
			text: `${name}\\n${centerMHz} MHz`,
			size: '14',
			color: WHITE,
			bgcolor: BLACK,
		},
		steps: [
			{
				down: [
					{
						actionId: 'play_toggle',
						options: {
							tsFile,
							centerMHz,
							loMode,
							loManualMHz: '',
							loSide: 'auto',
							invert: 'auto',
							bandwidth: '8',
							levelDbm: -50,
							loop: true,
							labelFromFile: true,
							showStatus: true,
							statusStyle: 'text',
							showAdvanced: false,
							constellation: 'QAM64',
							codeRate: '2/3',
							guard: '1/32',
							fft: '8k',
							rateMode: 'auto',
							tsRateBps: '',
						},
					},
				],
				up: [],
			},
		],
		feedbacks: [
			{ feedbackId: 'job_playing', options: { tsFile, centerMHz } },
			{ feedbackId: 'job_starting', options: { tsFile, centerMHz } },
			{ feedbackId: 'button_display', options: {} },
		],
	})

	const sources = {}
	const files = self.library && self.library.files ? self.library.files.slice(0, 64) : []
	files.forEach((f, i) => {
		const name = f
			.split(/[\\/]/)
			.pop()
			.replace(/\.[^.]+$/, '')
		sources[`source_${i + 1}`] = {
			type: 'button',
			category: 'Sources',
			name: `Source: ${name}`,
			style: { text: name, size: 'auto', color: WHITE, bgcolor: BLACK },
			steps: [{ down: [{ actionId: 'source_select', options: { tsFile: f, showStatus: true } }], up: [] }],
			feedbacks: [{ feedbackId: 'button_display', options: {} }],
		}
	})

	const dests = {}
	const rows = self.dest && self.dest.rows ? self.dest.rows.length : 0
	const slots = Math.max(Number(self.config && self.config.destSlots) || 32, rows)
	for (let n = 1; n <= slots; n++) {
		dests[`dest_${n}`] = {
			type: 'button',
			category: 'Destinations',
			name: `Destination slot ${n}`,
			style: { text: `Path $(${self.label}:dest_${n}_path)`, size: 'auto', color: WHITE, bgcolor: BLACK },
			steps: [{ down: [{ actionId: 'dest_take', options: { slot: n, keepArmed: false, showStatus: true } }], up: [] }],
			feedbacks: [{ feedbackId: 'button_display', options: {} }],
		}
	}

	return {
		...sources,
		source_cancel: {
			type: 'button',
			category: 'Sources',
			name: 'Cancel selected source',
			style: { text: 'CANCEL', size: '18', color: WHITE, bgcolor: combineRgb(60, 60, 60) },
			steps: [{ down: [{ actionId: 'source_clear', options: {} }], up: [] }],
			feedbacks: [{ feedbackId: 'source_armed', options: {} }],
		},
		...dests,
		dest_reload: {
			type: 'button',
			category: 'Destinations',
			name: 'Reload destination CSV',
			style: { text: `RELOAD\\n${v('dest_count')} dests`, size: '14', color: WHITE, bgcolor: BLACK },
			steps: [{ down: [{ actionId: 'reload_destinations', options: {} }], up: [] }],
			feedbacks: [],
		},
		play_1435_1870: playButton('CAM 1', firstFile, '1435.000', '1870'),
		play_direct: playButton('DIRECT', firstFile, '578.000', 'none'),
		rescan: {
			type: 'button',
			category: 'Status',
			name: 'Rescan TS library',
			style: { text: `RESCAN\\n${v('library_count')} files`, size: '14', color: WHITE, bgcolor: BLACK },
			steps: [{ down: [{ actionId: 'rescan_library', options: {} }], up: [] }],
			feedbacks: [],
		},
		stop: {
			type: 'button',
			category: 'Playout',
			name: 'Stop',
			style: { text: 'STOP', size: '24', color: WHITE, bgcolor: combineRgb(120, 0, 0) },
			steps: [{ down: [{ actionId: 'stop', options: {} }], up: [] }],
			feedbacks: [],
		},
		status: {
			type: 'button',
			category: 'Status',
			name: 'On-air status',
			style: {
				text: `${v('state')}\\n${v('dtu_mhz')} MHz\\n${v('elapsed')}`,
				size: '14',
				color: WHITE,
				bgcolor: BLACK,
			},
			steps: [{ down: [], up: [] }],
			feedbacks: [
				{ feedbackId: 'state_is', options: { state: 'playing' }, style: { bgcolor: combineRgb(0, 160, 0) } },
				{ feedbackId: 'error', options: {} },
			],
		},
		error_text: {
			type: 'button',
			category: 'Status',
			name: 'Last error',
			style: { text: v('last_error'), size: '7', color: WHITE, bgcolor: BLACK },
			steps: [{ down: [], up: [] }],
			feedbacks: [{ feedbackId: 'error', options: {} }],
		},
	}
}

module.exports = { getPresetDefinitions }
