// Stand-in for DtPlay.exe in tests. Usage: node fake-dtplay.js run|fail|crash-later
const mode = process.argv[2]
console.log('DtPlay - fake')
if (mode === 'fail') {
	console.error('Device not found')
	process.exit(3)
} else if (mode === 'crash-later') {
	setTimeout(() => process.exit(5), 400)
} else {
	setInterval(() => {}, 1000)
}
