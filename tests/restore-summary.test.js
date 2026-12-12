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

test( 'missing or malformed values give an empty list', () => {
	assert.deepEqual( cachesCleared( null ), [] );
	assert.deepEqual( cachesCleared( {} ), [] );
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
