/**
 * friendlyError(): known failures get a plain title and a "what to do" line.
 */

const test = require( 'node:test' );
const assert = require( 'node:assert/strict' );
const { friendlyError } = require( '../src/utils/friendlyError.js' );

const err = ( message, extra = {} ) => Object.assign( new Error( message ), extra );

const CASES = [
	[ { code: 'preflight_blockers_exist' }, 'Restore checks found problems' ],
	[ { code: 'recovery_checkpoint_missing' }, 'A recovery checkpoint is needed first' ],
	[ { code: 'confirmation_mismatch' }, 'The site name doesn’t match' ],
	[ { status: 413 }, 'The file is too large for this server' ],
	[ { status: 401 }, 'Your login session expired' ],
	[ { status: 403 }, 'Your login session expired' ],
	[ { code: 'rest_cookie_invalid_nonce', status: 403 }, 'Your login session expired' ],
	[ { code: 'network_error' }, 'The server didn’t respond in time' ],
	[ { status: 502 }, 'The server didn’t respond in time' ],
	[ { status: 503 }, 'The server didn’t respond in time' ],
	[ { status: 504 }, 'The server didn’t respond in time' ],
	[ { status: 500 }, 'The server hit an error' ],
];

for ( const [ extra, title ] of CASES ) {
	test( `maps ${ JSON.stringify( extra ) } to "${ title }"`, () => {
		const r = friendlyError( err( 'raw server text', extra ) );
		assert.equal( r.title, title );
		assert.ok( r.help.length > 0, 'has a what-to-do line' );
		assert.equal( r.detail, 'raw server text', 'keeps the original message' );
	} );
}

test( 'a specific code wins over a generic status', () => {
	assert.equal( friendlyError( err( 'x', { code: 'preflight_blockers_exist', status: 409 } ) ).title, 'Restore checks found problems' );
	assert.equal( friendlyError( err( 'x', { code: 'recovery_checkpoint_missing', status: 500 } ) ).title, 'A recovery checkpoint is needed first' );
} );

test( 'unknown errors fall back without a help line', () => {
	const r = friendlyError( err( 'Disk quota exceeded' ) );
	assert.equal( r.title, 'Something went wrong' );
	assert.equal( r.help, '' );
	assert.equal( r.detail, 'Disk quota exceeded' );
} );

test( 'accepts plain objects, strings and nothing', () => {
	assert.equal( friendlyError( { status: 413, message: 'too big' } ).title, 'The file is too large for this server' );
	assert.equal( friendlyError( 'plain text' ).detail, 'plain text' );
	assert.equal( friendlyError( undefined ).title, 'Something went wrong' );
} );

test( 'browser network failures read as a timeout', () => {
	assert.equal( friendlyError( new TypeError( 'Failed to fetch' ) ).title, 'The server didn’t respond in time' );
	assert.equal( friendlyError( new TypeError( 'NetworkError when attempting to fetch resource.' ) ).title, 'The server didn’t respond in time' );
} );

test( 'an HTML error page instead of JSON reads as a server error', () => {
	assert.equal( friendlyError( new SyntaxError( 'Unexpected token \'<\', "<html>" is not valid JSON' ) ).title, 'The server hit an error' );
} );

test( 'restError carries the WP_Error code and HTTP status', () => {
	const { restError } = require( '../src/utils/api.js' );
	const e = restError( { status: 409 }, { code: 'preflight_blockers_exist', message: 'Blocked: low disk' }, 'fallback' );
	assert.equal( e.message, 'Blocked: low disk' );
	assert.equal( e.code, 'preflight_blockers_exist' );
	assert.equal( e.status, 409 );
	assert.equal( restError( { status: 500 }, null, 'fallback' ).message, 'fallback' );
} );

test( 'help text points at the right place', () => {
	assert.match( friendlyError( { status: 413 } ).help, /migrate-lift-files\/import/ );
	assert.match( friendlyError( { status: 413 } ).help, /Scan Staging Folder/ );
	assert.match( friendlyError( { code: 'recovery_checkpoint_missing' } ).help, /recovery checkpoint/ );
	assert.doesNotMatch( friendlyError( { code: 'recovery_checkpoint_missing' } ).help, /go back/i );
	assert.match( friendlyError( { code: 'preflight_blockers_exist' } ).help, /Technical details/ );
} );

test( 'destination-site errors are not blamed on this site’s login', () => {
	const r = friendlyError( err( 'Remote error (401): bad signature', { code: 'remote_error_401', status: 401 } ) );
	assert.equal( r.title, 'The destination site returned an error' );
	assert.match( r.help, /destination/ );
	assert.equal( friendlyError( err( 'x', { code: 'remote_error_500', status: 500 } ) ).title, 'The destination site returned an error' );
} );

test( 'a known destination error code is explained like a local one', () => {
	assert.equal( friendlyError( err( 'x', { code: 'remote_error_400', status: 400, remoteCode: 'confirmation_mismatch' } ) ).title, 'The site name doesn’t match' );
} );

test( 'restError keeps the destination code from WP_Error data', () => {
	const { restError } = require( '../src/utils/api.js' );
	const e = restError( { status: 409 }, { code: 'remote_error_409', message: 'm', data: { status: 409, remote_code: 'preflight_blockers_exist' } }, 'f' );
	assert.equal( e.remoteCode, 'preflight_blockers_exist' );
} );
