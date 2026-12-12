/**
 * Cache plugin compatibility: purging after restores, deferred purge, server-specific files,
 * export exclusions and no-cache responses.
 */

const test = require( 'node:test' );
const assert = require( 'node:assert/strict' );
const { findPhpBinary, pluginPath, runPhp } = require( './helpers/php' );

const php = findPhpBinary();
const skip = php ? false : 'no PHP binary found';

// Minimal WordPress stubs. Actions are real (callbacks run), so has_action/do_action behave like WP.
const PRELUDE = String.raw`
define( 'ABSPATH', sys_get_temp_dir() . '/' );
$GLOBALS['ml_actions'] = array();
$GLOBALS['ml_calls']   = array();
$GLOBALS['ml_log']     = array();
$GLOBALS['ml_ext']     = false;
function ml_count( $n ) { $GLOBALS['ml_calls'][ $n ] = ( $GLOBALS['ml_calls'][ $n ] ?? 0 ) + 1; }
function __( $s, $d = '' ) { return $s; }
function add_action( $h, $cb, $p = 10, $a = 1 ) { $GLOBALS['ml_actions'][ $h ][] = $cb; return true; }
function has_action( $h, $cb = false ) { return ! empty( $GLOBALS['ml_actions'][ $h ] ); }
function do_action( $h, ...$args ) { ml_count( 'action:' . $h ); foreach ( $GLOBALS['ml_actions'][ $h ] ?? array() as $cb ) { $cb( ...$args ); } }
function apply_filters( $h, $v ) { return isset( $GLOBALS['ml_filters'][ $h ] ) ? call_user_func( $GLOBALS['ml_filters'][ $h ], $v ) : $v; }
function nocache_headers() { ml_count( 'nocache_headers' ); }
function wp_cache_flush() { ml_count( 'wp_cache_flush' ); return true; }
function wp_using_ext_object_cache() { return $GLOBALS['ml_ext']; }
function wp_delete_file( $f ) { @unlink( $f ); }
function migrate_lift_private_dir( $f = '' ) {
	$d = sys_get_temp_dir() . '/mlcc_' . getmypid();
	if ( ! is_dir( $d ) ) { mkdir( $d ); }
	return $d . '/' . $f;
}
class Migrate_Lift_Activity_Logger {
	public static function info( $action, $message, $context = array(), $job_id = null ) { $GLOBALS['ml_log'][] = array( $action, $message ); }
}
`;
const REQUIRE = `require '${ pluginPath( 'includes/class-migrate-lift-cache-compat.php' ) }';\n`;

const PLUGIN_STUBS = String.raw`
function rocket_clean_domain() { ml_count( 'rocket_clean_domain' ); }
function rocket_clean_minify() { ml_count( 'rocket_clean_minify' ); }
function rocket_generate_config_file() { ml_count( 'rocket_generate_config_file' ); }
function w3tc_flush_all() { ml_count( 'w3tc_flush_all' ); }
function sg_cachepress_purge_everything() { ml_count( 'sg_cachepress_purge_everything' ); }
class autoptimizeCache { public static function clearall() { ml_count( 'autoptimize' ); } }
add_action( 'litespeed_purge_all', function () { ml_count( 'litespeed' ); } );
`;

test( 'detects_each_plugin: purges every installed cache plugin once and reports it', { skip }, () => {
	const r = runPhp( php, PRELUDE + PLUGIN_STUBS + REQUIRE + `
		$names = Migrate_Lift_Cache_Compat::purge_all();
		echo json_encode( array( 'names' => $names, 'calls' => $GLOBALS['ml_calls'] ) );
	` );
	assert.deepEqual( r.names, [ 'WP Rocket', 'LiteSpeed Cache', 'W3 Total Cache', 'SiteGround Optimizer', 'Autoptimize' ] );
	for ( const fn of [ 'rocket_clean_domain', 'rocket_clean_minify', 'rocket_generate_config_file', 'w3tc_flush_all', 'sg_cachepress_purge_everything', 'autoptimize', 'litespeed', 'wp_cache_flush' ] ) {
		assert.equal( r.calls[ fn ], 1, `${ fn } called once` );
	}
	assert.equal( r.calls[ 'action:migrate_lift_purge_caches' ], 1, 'extension action fires once' );
} );

test( 'no_plugins_returns_empty: nothing installed → no names', { skip }, () => {
	const r = runPhp( php, PRELUDE + REQUIRE + `echo json_encode( Migrate_Lift_Cache_Compat::purge_all() );` );
	assert.deepEqual( r, [] );
} );

test( 'object cache is reported only when a persistent object cache is in use', { skip }, () => {
	const r = runPhp( php, PRELUDE + REQUIRE + `$GLOBALS['ml_ext'] = true; echo json_encode( Migrate_Lift_Cache_Compat::purge_all() );` );
	assert.deepEqual( r, [ 'Object cache' ] );
} );

test( 'one_failing_provider_does_not_stop_others', { skip }, () => {
	const r = runPhp( php, PRELUDE + String.raw`
		function rocket_clean_domain() { ml_count( 'rocket_clean_domain' ); }
		function w3tc_flush_all() { throw new Exception( 'broken W3TC config' ); }
		class autoptimizeCache { public static function clearall() { ml_count( 'autoptimize' ); } }
	` + REQUIRE + `echo json_encode( Migrate_Lift_Cache_Compat::purge_all() );` );
	assert.deepEqual( r, [ 'WP Rocket', 'Autoptimize' ] );
} );

test( 'deferred_flag_deleted_before_purge and runs only once', { skip }, () => {
	const r = runPhp( php, PRELUDE + String.raw`
		$GLOBALS['flag_seen_during_purge'] = null;
		function w3tc_flush_all() {
			$GLOBALS['flag_seen_during_purge'] = file_exists( migrate_lift_private_dir( 'cache-purge.flag' ) );
		}
	` + REQUIRE + `
		Migrate_Lift_Cache_Compat::schedule_deferred_purge();
		$scheduled = file_exists( migrate_lift_private_dir( 'cache-purge.flag' ) );
		Migrate_Lift_Cache_Compat::maybe_run_deferred_purge();
		Migrate_Lift_Cache_Compat::maybe_run_deferred_purge();
		echo json_encode( array(
			'scheduled' => $scheduled,
			'seen'      => $GLOBALS['flag_seen_during_purge'],
			'left'      => file_exists( migrate_lift_private_dir( 'cache-purge.flag' ) ),
			'log'       => $GLOBALS['ml_log'],
		) );
	` );
	assert.equal( r.scheduled, true );
	assert.equal( r.seen, false, 'flag removed before purging' );
	assert.equal( r.left, false );
	assert.equal( r.log.length, 1, 'logged once' );
	assert.equal( r.log[ 0 ][ 0 ], 'cache_purge' );
	assert.match( r.log[ 0 ][ 1 ], /W3 Total Cache/ );
} );

test( 'server_specific_paths: drop-ins and generated configs are server-specific', { skip }, () => {
	const yes = [ 'object-cache.php', 'advanced-cache.php', 'db.php', '.litespeed_conf.dat', 'wp-rocket-config/example.com.php', 'wp-rocket-config', 'breeze-config/x.php' ];
	const no = [ 'plugins/wp-rocket/inc/x.php', 'uploads/object-cache.php', 'themes/db.php', 'wp-rocket-config-old/a.php' ];
	const r = runPhp( php, PRELUDE + REQUIRE + `
		$out = array();
		foreach ( ${ JSON.stringify( [ ...yes, ...no ] ) } as $p ) { $out[ $p ] = Migrate_Lift_Cache_Compat::is_server_specific( $p ); }
		echo json_encode( $out );
	` );
	for ( const p of yes ) {
		assert.equal( r[ p ], true, `${ p } is server-specific` );
	}
	for ( const p of no ) {
		assert.equal( r[ p ], false, `${ p } is not server-specific` );
	}
} );

test( 'nocache_defines_donotcachepage', { skip }, () => {
	const r = runPhp( php, PRELUDE + REQUIRE + `
		Migrate_Lift_Cache_Compat::send_nocache();
		echo json_encode( array( 'defined' => defined( 'DONOTCACHEPAGE' ) && DONOTCACHEPAGE, 'calls' => $GLOBALS['ml_calls'] ) );
	` );
	assert.equal( r.defined, true );
	assert.equal( r.calls[ 'action:litespeed_control_set_nocache' ], 1 );
} );

// ---- Task 2: restore paths ----

const fs = require( 'node:fs' );
const path = require( 'node:path' );
const read = ( rel ) => fs.readFileSync( path.join( __dirname, '..', rel ), 'utf-8' );

/** Source of a PHP function, from its declaration to the next top-level function. */
function phpFunction( source, name ) {
	const start = source.indexOf( `function ${ name }(` );
	assert.ok( start >= 0, `${ name } exists` );
	const next = source.indexOf( '\nfunction ', start + 10 );
	return source.slice( start, next < 0 ? undefined : next );
}

test( 'drop_ins_protected: restores never overwrite or delete server cache files', { skip }, () => {
	const r = runPhp( php, PRELUDE + REQUIRE + `
		function plugin_basename( $f ) { return 'migrate-lift/migrate-lift.php'; }
		require '${ pluginPath( 'includes/class-migrate-lift-file-replacement-engine.php' ) }';
		$out = array();
		foreach ( array( 'wp-content/object-cache.php', 'wp-content/advanced-cache.php', 'wp-content/db.php', 'wp-content/wp-rocket-config/a.php', 'wp-content/plugins/akismet/akismet.php', 'wp-content/uploads/object-cache.php' ) as $p ) {
			$out[ $p ] = Migrate_Lift_File_Replacement_Engine::is_protected_path( $p );
		}
		echo json_encode( $out );
	` );
	assert.equal( r[ 'wp-content/object-cache.php' ], true );
	assert.equal( r[ 'wp-content/advanced-cache.php' ], true );
	assert.equal( r[ 'wp-content/db.php' ], true );
	assert.equal( r[ 'wp-content/wp-rocket-config/a.php' ], true );
	assert.equal( r[ 'wp-content/plugins/akismet/akismet.php' ], false );
	assert.equal( r[ 'wp-content/uploads/object-cache.php' ], false );
} );

test( 'restore_execute_reports_caches: restore and remote apply purge and report caches', () => {
	const body = phpFunction( read( 'includes/rest-api.php' ), 'migrate_lift_rest_restore_execute' );
	assert.ok( body.includes( 'Migrate_Lift_Cache_Compat::purge_all()' ) );
	assert.ok( body.includes( 'Migrate_Lift_Cache_Compat::schedule_deferred_purge()' ) );
	assert.ok( body.includes( "'caches_cleared'" ) );
} );

test( 'no_inline_flush_left: restore paths use the cache layer', () => {
	for ( const rel of [ 'includes/class-migrate-lift-database-replacement-engine.php', 'includes/import.php' ] ) {
		const src = read( rel );
		assert.ok( ! src.includes( 'sg_cachepress_purge_everything' ), `${ rel } has no direct SiteGround call` );
		assert.ok( ! /^\s*wp_cache_flush\(\);/m.test( src ), `${ rel } has no bare wp_cache_flush()` );
	}
	assert.ok( read( 'includes/class-migrate-lift-database-replacement-engine.php' ).includes( 'Migrate_Lift_Cache_Compat::purge_object_cache()' ), 'table cutover flushes the object cache' );
	const cleanup = phpFunction( read( 'includes/import.php' ), 'migrate_lift_cleanup_step' );
	assert.ok( cleanup.includes( 'Migrate_Lift_Cache_Compat::purge_all()' ), 'cleanup step purges with the new site loaded' );
} );

test( 'legacy_swap_skips_server_specific: full import keeps the destination cache files', () => {
	const body = phpFunction( read( 'includes/import.php' ), 'migrate_lift_import_swap' );
	assert.ok( body.includes( 'Migrate_Lift_Cache_Compat::is_server_specific' ) );
} );

// ---- Task 3: export exclusions and no-cache responses ----

const GENERATED_CACHE_DIRS = [ 'wp-rocket-config', 'breeze-config', 'et-cache', 'wphb-cache', 'wphb-logs', 'endurance-page-cache' ];

test( 'export_excludes_generated_cache_dirs', { skip }, () => {
	const r = runPhp( php, PRELUDE + `
		define( 'MIGRATE_LIFT_STORE', 'migrate-lift-files' );
		require '${ pluginPath( 'includes/export.php' ) }';
		$out = array();
		foreach ( ${ JSON.stringify( [ ...GENERATED_CACHE_DIRS, 'plugins/wp-rocket/wp-rocket.php', 'uploads/2026/12/a.jpg' ] ) } as $p ) {
			$out[ $p ] = migrate_lift_is_excluded( $p );
		}
		echo json_encode( $out );
	` );
	for ( const p of GENERATED_CACHE_DIRS ) { // The walker prunes excluded folders, so children are never checked.
		assert.equal( r[ p ], true, `${ p } excluded` );
	}
	assert.equal( r[ 'plugins/wp-rocket/wp-rocket.php' ], false );
	assert.equal( r[ 'uploads/2026/12/a.jpg' ], false );
} );

test( 'compression_and_backup_lists_match the export exclusions', () => {
	const compression = read( 'includes/class-migrate-lift-compression.php' );
	const rulesStart = compression.indexOf( 'DEFAULT_CACHE_RULES' );
	const rules = compression.slice( rulesStart, compression.indexOf( ');', rulesStart ) );
	const backup = read( 'includes/class-migrate-lift-backup-engine.php' );
	const listStart = backup.indexOf( "'migrate_lift_exclude'" );
	const list = backup.slice( listStart, backup.indexOf( ');', listStart ) );
	for ( const dir of GENERATED_CACHE_DIRS ) {
		assert.ok( rules.includes( `'${ dir }'` ), `DEFAULT_CACHE_RULES has ${ dir }` );
		assert.ok( list.includes( `'${ dir }'` ), `backup engine excludes ${ dir }` );
	}
} );

test( 'rest_and_ajax_send_nocache', () => {
	assert.ok( read( 'includes/rest-api.php' ).includes( 'Migrate_Lift_Cache_Compat::send_nocache()' ) );
	assert.ok( phpFunction( read( 'includes/admin.php' ), 'migrate_lift_ajax' ).includes( 'Migrate_Lift_Cache_Compat::send_nocache()' ) );
} );

// ---- Final review fixes ----

test( 'purge_all never throws, even when a filter misbehaves', { skip }, () => {
	const r = runPhp( php, PRELUDE + REQUIRE + String.raw`
		$out = array();
		$GLOBALS['ml_filters']['migrate_lift_cache_providers'] = function () { return 'not an array'; };
		$out['non_array'] = Migrate_Lift_Cache_Compat::purge_all();
		$GLOBALS['ml_filters']['migrate_lift_cache_providers'] = function () { throw new Exception( 'bad filter' ); };
		$out['throwing'] = Migrate_Lift_Cache_Compat::purge_all();
		echo json_encode( $out );
	` );
	assert.deepEqual( r, { non_array: [], throwing: [] } );
} );

test( 'restore_execute schedules the deferred purge before purging (a fatal must not lose it)', () => {
	const body = phpFunction( read( 'includes/rest-api.php' ), 'migrate_lift_rest_restore_execute' );
	assert.ok( body.indexOf( 'schedule_deferred_purge()' ) < body.indexOf( 'Migrate_Lift_Cache_Compat::purge_all()' ) );
} );

test( 'legacy swap only flushes the object cache in-request; cleanup purges after the state is cleared', () => {
	const swap = phpFunction( read( 'includes/import.php' ), 'migrate_lift_import_swap' );
	assert.ok( ! swap.includes( 'purge_all()' ), 'no full purge with the old site loaded' );
	assert.ok( swap.includes( 'Migrate_Lift_Cache_Compat::purge_object_cache()' ) );
	assert.ok( swap.indexOf( 'schedule_deferred_purge()' ) < swap.indexOf( 'purge_object_cache()' ), 'deferred purge scheduled first' );
	const cleanup = phpFunction( read( 'includes/import.php' ), 'migrate_lift_cleanup_step' );
	assert.ok( cleanup.indexOf( "migrate_lift_state_delete( 'import' )" ) < cleanup.indexOf( 'Migrate_Lift_Cache_Compat::purge_all()' ), 'state cleared before purging' );
} );

test( 'remove_orphaned_dropins disables a kept drop-in whose cache plugin is gone', { skip }, () => {
	const r = runPhp( php, PRELUDE + REQUIRE + String.raw`
		$GLOBALS['ml_moves'] = 0;
		function migrate_lift_move( $from, $to ) { $GLOBALS['ml_moves']++; return rename( $from, $to ); }
		$root    = sys_get_temp_dir() . '/mldrop_' . getmypid() . '_' . mt_rand();
		$content = $root . '/wp-content';
		$plugins = $content . '/plugins';
		mkdir( $plugins . '/redis-cache', 0777, true );
		file_put_contents( $content . '/object-cache.php', "<?php
/**
 * W3 Total Cache Object Cache
 */
" );
		file_put_contents( $content . '/advanced-cache.php', "<?php
define( 'WP_ROCKET_ADVANCED_CACHE', true );
" );
		file_put_contents( $content . '/db.php', "<?php
// Some custom database layer
" );
		$first = Migrate_Lift_Cache_Compat::remove_orphaned_dropins( $content, $plugins );
		$state = array(
			'object' => file_exists( $content . '/object-cache.php' ),
			'object_disabled' => file_exists( $content . '/object-cache.php.migrate-lift-disabled' ),
			'advanced' => file_exists( $content . '/advanced-cache.php' ),
			'db' => file_exists( $content . '/db.php' ),
		);
		file_put_contents( $content . '/object-cache.php', "<?php
/*
 * Plugin Name: Redis Object Cache Drop-In
 */
" );
		$second = Migrate_Lift_Cache_Compat::remove_orphaned_dropins( $content, $plugins );
		$state['redis_kept'] = file_exists( $content . '/object-cache.php' );
		echo json_encode( array( 'first' => $first, 'second' => $second, 'state' => $state, 'moves' => $GLOBALS['ml_moves'] ) );
	` );
	assert.deepEqual( r.first.sort(), [ 'advanced-cache.php', 'object-cache.php' ] );
	assert.equal( r.state.object, false );
	assert.equal( r.state.object_disabled, true, 'kept as a disabled copy, not deleted' );
	assert.equal( r.state.advanced, false );
	assert.equal( r.state.db, true, 'unknown drop-ins are left alone' );
	assert.deepEqual( r.second, [], 'a drop-in whose plugin is present stays' );
	assert.equal( r.state.redis_kept, true );
	assert.equal( r.moves, 2, 'files are moved through migrate_lift_move()' );
} );

test( 'Plugin Check: the cache layer never calls rename() or writes via WP_CONTENT_DIR', () => {
	const src = read( 'includes/class-migrate-lift-cache-compat.php' );
	assert.ok( ! /\brename\s*\(/.test( src ), 'no direct rename()' );
	assert.ok( ! src.includes( 'WP_CONTENT_DIR' ), 'no WP_CONTENT_DIR' );
} );

test( 'restores disable orphaned drop-ins after files are replaced', () => {
	assert.ok( phpFunction( read( 'includes/rest-api.php' ), 'migrate_lift_rest_restore_execute' ).includes( 'Migrate_Lift_Cache_Compat::remove_orphaned_dropins()' ) );
	assert.ok( phpFunction( read( 'includes/import.php' ), 'migrate_lift_import_swap' ).includes( 'Migrate_Lift_Cache_Compat::remove_orphaned_dropins()' ) );
} );

test( 'remote errors keep the destination error code', () => {
	const src = read( 'includes/class-migrate-lift-direct-transfer-engine.php' );
	assert.ok( /'remote_code'\s*=>/.test( src ), 'WP_Error data carries remote_code' );
} );
