/**
 * cachesCleared(): reads the caches a restore purged, from the local or the remote response shape.
 */

const test = require( 'node:test' );
const assert = require( 'node:assert/strict' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );
const { cachesCleared } = require( '../src/utils/restoreSummary.js' );

test( 'reads caches_cleared from a local restore response', () => {
	assert.deepEqual( cachesCleared( { caches_cleared: [ 'WP Rocket', 'Object cache' ] } ), [ 'WP Rocket', 'Object cache' ] );
} );

test( 'reads caches_cleared from a remote apply response wrapped in data', () => {
	assert.deepEqual( cachesCleared( { data: { caches_cleared: [ 'LiteSpeed Cache' ] } } ), [ 'LiteSpeed Cache' ] );
} );

test( 'a response without the field (older MigrateLift) is unknown, not empty', () => {
	assert.equal( cachesCleared( null ), null );
	assert.equal( cachesCleared( {} ), null );
	assert.equal( cachesCleared( { data: {} } ), null );
} );

test( 'malformed values give an empty list', () => {
	assert.deepEqual( cachesCleared( { caches_cleared: 'WP Rocket' } ), [] );
	assert.deepEqual( cachesCleared( { caches_cleared: [ 'WP Rocket', 5, '' ] } ), [ 'WP Rocket' ] );
} );

test( 'both success screens show the shared after-restore block', () => {
	for ( const rel of [ 'src/components/restore/RestoreWizard.js', 'src/components/migrate/MigrationWizard.js' ] ) {
		const src = fs.readFileSync( path.join( __dirname, '..', rel ), 'utf-8' );
		assert.ok( src.includes( '<AfterRestore' ), `${ rel } renders AfterRestore` );
	}
} );

test( 'Overview start cards point at real tabs', () => {
	const { ROUTES } = require( '../src/utils/routes.js' );
	const src = fs.readFileSync( path.join( __dirname, '../src/views/DashboardView.js' ), 'utf-8' );
	const block = src.slice( src.indexOf( 'const startActions' ), src.indexOf( 'const protectionRows' ) );
	const routes = [ ...block.matchAll( /route: '([a-z]+)'/g ) ].map( ( m ) => m[ 1 ] );
	assert.deepEqual( routes, [ 'backups', 'migrate', 'import' ] );
	for ( const r of routes ) {
		assert.ok( ROUTES.includes( r ), `${ r } is a tab` );
	}
} );

test( 'AfterRestore hides the caches row when the destination did not report', () => {
	const src = fs.readFileSync( path.join( __dirname, '../src/components/common/AfterRestore.js' ), 'utf-8' );
	assert.ok( /caches\s*!==\s*null\s*&&/.test( src ) || /null\s*!==\s*caches\s*&&/.test( src ) );
} );

test( 'a failed preflight request is shown on the step that ran it (step 2)', () => {
	const src = fs.readFileSync( path.join( __dirname, '../src/components/restore/RestoreWizard.js' ), 'utf-8' );
	const step2 = src.slice( src.indexOf( '{ 2 === currentStep && (' ), src.indexOf( '{ 3 === currentStep && (' ) );
	assert.ok( step2.includes( '<ErrorBody error={ preflightError } />' ) );
} );
