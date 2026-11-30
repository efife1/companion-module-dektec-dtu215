// Finds playable transport-stream files in the TS library folder so buttons can pick them from a dropdown.
const fs = require('node:fs')
const path = require('node:path')

const TS_EXTENSIONS = new Set(['.ts', '.trp', '.mpts'])

/**
 * List TS files under `root`, as paths relative to it, sorted case-insensitively.
 * @returns {{files: string[], error: string|null, truncated: boolean}}
 */
function scanTsLibrary(root, { recursive = true, maxDepth = 5, maxFiles = 2000 } = {}) {
	const files = []
	let truncated = false
	if (!root) return { files, error: null, truncated }

	const walk = (dir, depth) => {
		if (files.length >= maxFiles) {
			truncated = true
			return
		}
		let entries
		try {
			entries = fs.readdirSync(dir, { withFileTypes: true })
		} catch (e) {
			if (dir === root) throw e
			return // skip unreadable subfolders
		}
		for (const ent of entries) {
			if (ent.name.startsWith('.') || ent.name.startsWith('$')) continue
			const full = path.join(dir, ent.name)
			if (ent.isDirectory()) {
				if (recursive && depth < maxDepth) walk(full, depth + 1)
			} else if (ent.isFile() && TS_EXTENSIONS.has(path.extname(ent.name).toLowerCase())) {
				if (files.length >= maxFiles) {
					truncated = true
					return
				}
				files.push(path.relative(root, full))
			}
		}
	}

	try {
		walk(root, 0)
	} catch (e) {
		const why =
			e && e.code === 'ENOENT' ? 'folder not found' : e && e.code === 'ERR_ACCESS_DENIED' ? 'no file access' : e.message
		return { files: [], error: `Cannot read TS library ${root}: ${why}`, truncated: false }
	}
	files.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }))
	return { files, error: null, truncated }
}

module.exports = { scanTsLibrary, TS_EXTENSIONS }
