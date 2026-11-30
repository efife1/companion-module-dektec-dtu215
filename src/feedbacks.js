const { combineRgb } = require('@companion-module/base')

function matchOptions(fileChoices) {
	return [
		{
			type: 'dropdown',
			id: 'tsFile',
			label: 'TS file',
			default: '',
			choices: [{ id: '', label: '(any file)' }, ...fileChoices],
			allowCustom: true,
		},
		{
			type: 'textinput',
			id: 'centerMHz',
			label: 'Centre frequency MHz (blank = any)',
			default: '',
			useVariables: true,
		},
	]
}

function getFeedbackDefinitions(self) {
	const files = self.tsFileChoices()
	const jobMatches = async (fb, context) => {
		const job = self.engine.job
		if (!job) return false
		const file = (await context.parseVariablesInString(fb.options.tsFile || '')).trim()
		const center = (await context.parseVariablesInString(fb.options.centerMHz || '')).trim()
		if (file && self.resolveTsPath(file).toLowerCase() !== job.tsFile.toLowerCase()) return false
		if (center && Math.abs(Number(center) - job.centerMHz) > 0.0005) return false
		return true
	}

	return {
		job_playing: {
			type: 'boolean',
			name: 'Stream is playing',
			description: 'True while the matching file/frequency is on air',
			defaultStyle: { bgcolor: combineRgb(0, 160, 0), color: combineRgb(255, 255, 255) },
			options: matchOptions(files),
			callback: async (fb, context) => self.engine.state === 'playing' && (await jobMatches(fb, context)),
		},
		job_starting: {
			type: 'boolean',
			name: 'Stream is starting / stopping',
			defaultStyle: { bgcolor: combineRgb(200, 160, 0), color: combineRgb(0, 0, 0) },
			options: matchOptions(files),
			callback: async (fb, context) =>
				(self.engine.state === 'starting' || self.engine.state === 'stopping') && (await jobMatches(fb, context)),
		},
		error: {
			type: 'boolean',
			name: 'Playout error',
			description: 'True after DtPlay failed or a button was refused. Cleared by the next Play or Stop.',
			defaultStyle: { bgcolor: combineRgb(200, 0, 0), color: combineRgb(255, 255, 255) },
			options: [],
			callback: () => self.engine.state === 'error',
		},
		button_display: {
			type: 'advanced',
			name: 'Button label & playout status',
			description:
				"Uses this button's Play action: shows the TS file name (if ticked there) and a playout status strip along the bottom",
			options: [],
			callback: (fb) => self.buttonDisplay(fb.controlId),
		},
		source_armed: {
			type: 'boolean',
			name: 'A source is selected',
			description: 'True while a source is waiting for a destination',
			defaultStyle: { bgcolor: combineRgb(200, 150, 0), color: combineRgb(0, 0, 0) },
			options: [],
			callback: () => !!self.armed,
		},
		state_is: {
			type: 'boolean',
			name: 'Playout state is…',
			defaultStyle: { bgcolor: combineRgb(0, 0, 160), color: combineRgb(255, 255, 255) },
			options: [
				{
					type: 'dropdown',
					id: 'state',
					label: 'State',
					default: 'playing',
					choices: ['idle', 'starting', 'playing', 'stopping', 'error'].map((s) => ({ id: s, label: s })),
				},
			],
			callback: (fb) => self.engine.state === fb.options.state,
		},
	}
}

module.exports = { getFeedbackDefinitions }
