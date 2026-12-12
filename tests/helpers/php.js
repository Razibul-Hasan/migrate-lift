/**
 * Shared helpers for tests that execute PHP: find a PHP binary (system or Local's bundled one)
 * and run a script file with a JSON result on stdout.
 */

const fs = require( 'node:fs' );
const os = require( 'node:os' );
const path = require( 'node:path' );
const { spawnSync } = require( 'node:child_process' );

function findPhpBinary() {
	if ( process.env.PHP_BIN && fs.existsSync( process.env.PHP_BIN ) ) {
		return process.env.PHP_BIN;
	}
	try {
		const res = spawnSync( 'php', [ '-v' ], { stdio: 'pipe' } );
		if ( res.status === 0 ) {
			return 'php';
		}
	} catch ( _err ) {
		// Continue.
	}
	if ( process.platform === 'win32' && process.env.APPDATA ) {
		const dir = path.join( process.env.APPDATA, 'Local', 'lightning-services' );
		if ( fs.existsSync( dir ) ) {
			for ( const entry of fs.readdirSync( dir ) ) {
				const candidate = path.join( dir, entry, 'bin', 'win64', 'php.exe' );
				if ( entry.startsWith( 'php-' ) && fs.existsSync( candidate ) ) {
					return candidate;
				}
			}
		}
	}
	return null;
}

/** Absolute, forward-slashed path to a file in the plugin. */
function pluginPath( rel ) {
	return path.join( __dirname, '..', '..', rel ).replace( /\\/g, '/' );
}

/**
 * Runs PHP source (without the opening tag) and returns the decoded JSON it echoes last.
 * Throws with PHP's output when the script fails or prints no JSON.
 */
function runPhp( php, source ) {
	const file = path.join( os.tmpdir(), `ml-test-${ process.pid }-${ Date.now() }-${ Math.random().toString( 36 ).slice( 2 ) }.php` );
	fs.writeFileSync( file, '<?php\n' + source );
	try {
		const res = spawnSync( php, [ file ], { encoding: 'utf-8' } );
		const out = ( res.stdout || '' ).trim();
		const last = out.split( '\n' ).pop();
		try {
			return JSON.parse( last );
		} catch ( _e ) {
			throw new Error( `PHP did not return JSON (exit ${ res.status }):\n${ out }\n${ res.stderr || '' }` );
		}
	} finally {
		fs.unlinkSync( file );
	}
}

module.exports = { findPhpBinary, pluginPath, runPhp };
