const { BANDWIDTHS, CONSTELLATIONS, CODE_RATES, GUARD_INTERVALS, FFT_MODES } = require('./rf')

const choices = (arr) => arr.map((v) => ({ id: String(v), label: String(v) }))

/**
 * Options that describe one playout job. Shared by the Play and Play/Stop actions.
 * @param {{id: string, label: string}[]} fileChoices  files found in the TS library folder
 */
function jobOptions(fileChoices = []) {
	return [
		{
			type: 'dropdown',
			id: 'tsFile',
			label: 'TS file (pick from the TS library folder, or type a full path)',
			default: fileChoices.length ? fileChoices[0].id : '',
			choices: fileChoices,
			allowCustom: true,
			tooltip:
				'Lists the .ts files in the TS library folder set in the connection settings, including subfolders. ' +
				'Use the "Rescan TS library" action after adding files.',
		},
		{
			type: 'checkbox',
			id: 'labelFromFile',
			label: 'Show the TS file name on the button',
			tooltip:
				'Replaces the button text with the file name without its extension. Needs the "Button label & playout status" feedback on the button (the presets include it).',
			default: true,
		},
		{
			type: 'checkbox',
			id: 'showStatus',
			label: 'Show playout status on the button',
			tooltip: 'Time through the file while playing; READY, STARTING, ERROR otherwise',
			default: true,
		},
		{
			type: 'dropdown',
			id: 'statusStyle',
			label: 'Status style',
			default: 'text',
			choices: [
				{ id: 'text', label: 'Text line + background colour (works on every button)' },
				{ id: 'strip', label: 'Graphic strip with progress bar (button needs an Image layer)' },
			],
			isVisible: (o) => o.showStatus !== false,
		},
		{
			type: 'textinput',
			id: 'centerMHz',
			label: 'Centre frequency (MHz), as the receiver sees it',
			default: '1435.000',
			useVariables: true,
			regex: '/^\\s*(\\$\\(.+\\)|\\d+(\\.\\d+)?)\\s*$/',
		},
		{
			type: 'dropdown',
			id: 'loMode',
			label: 'Converter LO',
			default: '1870',
			choices: [
				{ id: 'none', label: 'None (DTU plays the centre frequency)' },
				{ id: '1870', label: '1870 MHz' },
				{ id: '9200', label: '9200 MHz' },
				{ id: 'manual', label: 'Manual…' },
			],
		},
		{
			type: 'textinput',
			id: 'loManualMHz',
			label: 'Manual LO (MHz)',
			default: '',
			useVariables: true,
			isVisible: (o) => o.loMode === 'manual',
		},
		{
			type: 'dropdown',
			id: 'loSide',
			label: 'LO side',
			tooltip: 'Auto: high side (DTU = LO - centre) when the LO is above the centre frequency, otherwise low side',
			default: 'auto',
			choices: [
				{ id: 'auto', label: 'Auto' },
				{ id: 'high', label: 'High side: DTU = LO - centre' },
				{ id: 'low', label: 'Low side: DTU = centre - LO' },
			],
			isVisible: (o) => o.loMode !== 'none',
		},
		{
			type: 'dropdown',
			id: 'invert',
			label: 'Spectrum inversion',
			tooltip: 'Auto inverts for a high-side LO, which flips the spectrum',
			default: 'auto',
			choices: [
				{ id: 'auto', label: 'Auto' },
				{ id: 'on', label: 'On' },
				{ id: 'off', label: 'Off' },
			],
		},
		{
			type: 'dropdown',
			id: 'bandwidth',
			label: 'Bandwidth (MHz)',
			default: '8',
			choices: choices(BANDWIDTHS),
		},
		{
			type: 'number',
			id: 'levelDbm',
			label: 'Output level (dBm)',
			default: -50,
			min: -80,
			max: 0,
			step: 0.5,
		},
		{
			type: 'checkbox',
			id: 'loop',
			label: 'Loop forever',
			default: true,
		},
		{
			type: 'checkbox',
			id: 'showAdvanced',
			label: 'Show DVB-T settings',
			default: false,
		},
		{
			type: 'dropdown',
			id: 'constellation',
			label: 'Constellation',
			default: 'QAM64',
			choices: choices(Object.keys(CONSTELLATIONS)),
			isVisible: (o) => !!o.showAdvanced,
		},
		{
			type: 'dropdown',
			id: 'codeRate',
			label: 'Code rate',
			default: '2/3',
			choices: choices(Object.keys(CODE_RATES)),
			isVisible: (o) => !!o.showAdvanced,
		},
		{
			type: 'dropdown',
			id: 'guard',
			label: 'Guard interval',
			default: '1/32',
			choices: choices(Object.keys(GUARD_INTERVALS)),
			isVisible: (o) => !!o.showAdvanced,
		},
		{
			type: 'dropdown',
			id: 'fft',
			label: 'FFT mode',
			default: '8k',
			choices: choices(FFT_MODES),
			isVisible: (o) => !!o.showAdvanced,
		},
		{
			type: 'dropdown',
			id: 'rateMode',
			label: 'TS rate',
			default: 'auto',
			choices: [
				{ id: 'auto', label: 'Auto (from the DVB-T settings)' },
				{ id: 'manual', label: 'Manual' },
			],
			isVisible: (o) => !!o.showAdvanced,
		},
		{
			type: 'textinput',
			id: 'tsRateBps',
			label: 'Manual TS rate (bit/s)',
			default: '',
			isVisible: (o) => !!o.showAdvanced && o.rateMode === 'manual',
		},
	]
}

function getActionDefinitions(self) {
	const files = self.tsFileChoices()
	return {
		play: {
			name: 'Play TS file',
			description: 'Stops whatever is playing, then plays this file on the DTU-215',
			options: jobOptions(files),
			callback: async (action, context) => {
				await self.registerButton(action, context)
				await self.playFromOptions(action.options, context, { toggle: false })
			},
			subscribe: (action, context) => self.registerButton(action, context),
			unsubscribe: (action) => self.unregisterButton(action),
		},
		play_toggle: {
			name: 'Play / Stop TS file',
			description: 'Plays this file, or stops it if this same file and frequency is already playing',
			options: jobOptions(files),
			callback: async (action, context) => {
				await self.registerButton(action, context)
				await self.playFromOptions(action.options, context, { toggle: true })
			},
			subscribe: (action, context) => self.registerButton(action, context),
			unsubscribe: (action) => self.unregisterButton(action),
		},
		stop: {
			name: 'Stop',
			options: [],
			callback: async () => {
				await self.engine.stop()
			},
		},
		source_select: {
			name: 'Source: select TS file',
			description:
				'Arms this file. The next Destination press plays it. Pressing it again clears it. ' +
				'Use a trigger on the "armed" variable (or a Surface: Set page action) to jump to the destination page.',
			options: [
				{
					type: 'dropdown',
					id: 'tsFile',
					label: 'TS file (pick from the TS library folder, or type a full path)',
					default: files.length ? files[0].id : '',
					choices: files,
					allowCustom: true,
				},
				{
					type: 'checkbox',
					id: 'showStatus',
					label: 'Colour the button: amber while selected, green while on air',
					default: true,
				},
			],
			callback: async (action, context) => {
				await self.registerButton(action, context)
				const tsFile = self.resolveTsPath(await context.parseVariablesInString(String(action.options.tsFile ?? '')))
				self.armSource(tsFile)
			},
			subscribe: (action, context) => self.registerButton(action, context),
			unsubscribe: (action) => self.unregisterButton(action),
		},
		source_clear: {
			name: 'Source: clear selection',
			description: 'Cancels a selected source without playing it',
			options: [],
			callback: async () => self.disarm(),
		},
		dest_take: {
			name: 'Destination: play selected source',
			description:
				'Plays the selected source at the frequency in this row of the destination CSV (slot 1 = first row), then clears the selection',
			options: [
				{
					type: 'number',
					id: 'slot',
					label: 'Destination slot (row of the destination CSV)',
					default: 1,
					min: 1,
					max: 999,
				},
				{
					type: 'checkbox',
					id: 'keepArmed',
					label: 'Keep the source selected after playing (to send it to several destinations in turn)',
					default: false,
				},
				{
					type: 'checkbox',
					id: 'showStatus',
					label: 'Show what is playing on this destination',
					default: true,
				},
			],
			callback: async (action, context) => {
				await self.registerButton(action, context)
				await self.takeDestination(Number(action.options.slot) || 1, { keepArmed: !!action.options.keepArmed })
			},
			subscribe: (action, context) => self.registerButton(action, context),
			unsubscribe: (action) => self.unregisterButton(action),
		},
		reload_destinations: {
			name: 'Reload destination CSV',
			options: [],
			callback: async () => self.reloadDestinations(true),
		},
		rescan_library: {
			name: 'Rescan TS library',
			description: 'Re-reads the TS library folder so new files appear in the TS file lists',
			options: [],
			callback: async () => {
				self.rescanLibrary(true)
			},
		},
	}
}

module.exports = { getActionDefinitions, jobOptions }
