/**
 * resolveRoute(): hash → tab, with aliases for links that predate the simpler tabs.
 */

const test = require( 'node:test' );
const assert = require( 'node:assert/strict' );
const { ROUTES, resolveRoute } = require( '../src/utils/routes.js' );

test( 'schedule_alias: #schedule opens Backups at the schedule section', () => {
	assert.deepEqual( resolveRoute( '#schedule' ), { route: 'backups', section: 'schedule' } );
} );

test( 'restore_alias: #restore opens the Restore tab', () => {
	assert.deepEqual( resolveRoute( '#restore' ), { route: 'import', section: null } );
} );

test( 'case_and_slash: #/Backups resolves to backups', () => {
	assert.deepEqual( resolveRoute( '#/Backups' ), { route: 'backups', section: null } );
} );

test( 'every tab resolves to itself', () => {
	for ( const r of ROUTES ) {
		assert.deepEqual( resolveRoute( `#${ r }` ), { route: r, section: null } );
	}
} );

test( 'unknown_falls_back to the Overview', () => {
	assert.deepEqual( resolveRoute( '#nope' ), { route: 'dashboard', section: null } );
	assert.deepEqual( resolveRoute( '' ), { route: 'dashboard', section: null } );
	assert.deepEqual( resolveRoute( undefined ), { route: 'dashboard', section: null } );
} );

test( 'Schedule is no longer a tab of its own', () => {
	assert.deepEqual( ROUTES, [ 'dashboard', 'backups', 'import', 'migrate', 'activity', 'settings' ] );
} );

test( 'hash changes to non-tab anchors (WP skip links) are ignored', () => {
	const { routeForHashChange } = require( '../src/utils/routes.js' );
	assert.equal( routeForHashChange( '#wpbody-content' ), null );
	assert.equal( routeForHashChange( '#wp-toolbar' ), null );
	assert.equal( routeForHashChange( '' ), null );
	assert.deepEqual( routeForHashChange( '#schedule' ), { route: 'backups', section: 'schedule' } );
	assert.deepEqual( routeForHashChange( '#migrate' ), { route: 'migrate', section: null } );
} );

test( 'App uses routeForHashChange for hash changes', () => {
	const src = require( 'node:fs' ).readFileSync( require( 'node:path' ).join( __dirname, '../src/App.js' ), 'utf-8' );
	const handler = src.slice( src.indexOf( 'const handleHashChange' ), src.indexOf( "window.addEventListener( 'hashchange'" ) );
	assert.ok( handler.includes( 'routeForHashChange(' ) );
} );
