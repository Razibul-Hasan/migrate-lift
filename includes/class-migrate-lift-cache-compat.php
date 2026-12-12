<?php
/**
 * Cache plugin compatibility.
 *
 * - Purges every detected page, minify, object and CDN cache after a restore.
 * - Repeats the purge on the next request, when the restored site's own plugins are loaded.
 * - Names the wp-content files that belong to the server (cache drop-ins and generated configs)
 *   so restores never overwrite or delete the destination's own copies.
 * - Keeps MigrateLift's own responses out of page caches and CDNs.
 *
 * Every provider is optional and isolated: a missing plugin is skipped, a failing one is ignored.
 *
 * @package MigrateLift
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class Migrate_Lift_Cache_Compat
 */
class Migrate_Lift_Cache_Compat {

	/**
	 * Flag file (in the private storage folder) that asks the next request to purge again.
	 * A file survives the database table swap; an option would not.
	 */
	const DEFERRED_FLAG = 'cache-purge.flag';

	/**
	 * Cache providers: name => callable that purges and returns true when the cache was present.
	 *
	 * @return array<string, callable>
	 */
	public static function providers() {
		$providers = array(
			'Object cache'         => array( __CLASS__, 'purge_object_cache' ),
			'OPcache'              => array( __CLASS__, 'purge_opcache' ),
			'WP Rocket'            => function () {
				if ( ! function_exists( 'rocket_clean_domain' ) ) {
					return false;
				}
				rocket_clean_domain();
				if ( function_exists( 'rocket_clean_minify' ) ) {
					rocket_clean_minify();
				}
				// Rebuilds the per-domain config file after a domain change.
				if ( function_exists( 'rocket_generate_config_file' ) ) {
					rocket_generate_config_file();
				}
				return true;
			},
			'LiteSpeed Cache'      => function () {
				return self::run_action( 'litespeed_purge_all', defined( 'LSCWP_V' ) );
			},
			'W3 Total Cache'       => function () {
				if ( ! function_exists( 'w3tc_flush_all' ) ) {
					return false;
				}
				w3tc_flush_all();
				return true;
			},
			'SiteGround Optimizer' => function () {
				if ( ! function_exists( 'sg_cachepress_purge_everything' ) ) {
					return false;
				}
				sg_cachepress_purge_everything();
				return true;
			},
			'Autoptimize'          => function () {
				if ( ! class_exists( 'autoptimizeCache' ) || ! method_exists( 'autoptimizeCache', 'clearall' ) ) {
					return false;
				}
				autoptimizeCache::clearall();
				return true;
			},
			'Cloudflare'           => function () {
				if ( ! class_exists( '\CF\WordPress\Hooks' ) ) {
					return false;
				}
				$hooks = new \CF\WordPress\Hooks();
				$hooks->purgeCacheEverything();
				return true;
			},
			'WP Super Cache'       => function () {
				if ( ! function_exists( 'wp_cache_clear_cache' ) ) {
					return false;
				}
				wp_cache_clear_cache();
				return true;
			},
			'WP Fastest Cache'     => function () {
				return self::run_action( 'wpfc_clear_all_cache', false, true );
			},
			'Breeze'               => function () {
				return self::run_action( 'breeze_clear_all_cache' );
			},
			'Cache Enabler'        => function () {
				return self::run_action( 'cache_enabler_clear_complete_cache' );
			},
			'Hummingbird'          => function () {
				return self::run_action( 'wphb_clear_page_cache' );
			},
			'Nginx Helper'         => function () {
				return self::run_action( 'rt_nginx_helper_purge_all' );
			},
			'Comet Cache'          => function () {
				if ( ! class_exists( 'comet_cache' ) || ! method_exists( 'comet_cache', 'clear' ) ) {
					return false;
				}
				comet_cache::clear();
				return true;
			},
			'WP Engine'            => function () {
				if ( ! class_exists( 'WpeCommon' ) ) {
					return false;
				}
				foreach ( array( 'purge_memcached', 'purge_varnish_cache' ) as $method ) {
					if ( method_exists( 'WpeCommon', $method ) ) {
						call_user_func( array( 'WpeCommon', $method ) );
					}
				}
				return true;
			},
		);

		/**
		 * Filters the cache providers purged after a restore.
		 *
		 * @param array<string, callable> $providers Name => callable returning true when purged.
		 */
		return apply_filters( 'migrate_lift_cache_providers', $providers );
	}

	/**
	 * Purges every detected cache. Never throws.
	 *
	 * @return string[] Names of the caches that were purged.
	 */
	public static function purge_all() {
		$purged = array();
		try {
			$providers = self::providers();
		} catch ( Throwable $e ) {
			$providers = array(); // A broken migrate_lift_cache_providers filter must not fail a restore.
		}
		foreach ( is_array( $providers ) ? $providers : array() as $name => $callback ) {
			try {
				if ( is_callable( $callback ) && call_user_func( $callback ) && 'OPcache' !== $name ) {
					$purged[] = (string) $name;
				}
			} catch ( Throwable $e ) {
				unset( $e ); // A broken cache plugin must not stop the others or the restore.
			}
		}
		$purged = array_values( array_unique( $purged ) );

		try {
			/**
			 * Fires after MigrateLift purged caches, so other plugins can purge theirs.
			 *
			 * @param string[] $purged Names of the caches purged.
			 */
			do_action( 'migrate_lift_purge_caches', $purged );
		} catch ( Throwable $e ) {
			unset( $e );
		}

		return $purged;
	}

	/**
	 * Asks the next request to purge again, with the restored site's plugins loaded.
	 */
	public static function schedule_deferred_purge() {
		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_file_put_contents
		@file_put_contents( migrate_lift_private_dir( self::DEFERRED_FLAG ), (string) time() ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
	}

	/**
	 * Runs a purge requested by schedule_deferred_purge(). Hooked on init.
	 */
	public static function maybe_run_deferred_purge() {
		$flag = migrate_lift_private_dir( self::DEFERRED_FLAG );
		if ( ! file_exists( $flag ) ) {
			return;
		}
		// Delete first: if a cache plugin fatals during the purge, it must not retry on every request.
		wp_delete_file( $flag );
		if ( file_exists( $flag ) ) {
			return;
		}

		$names = self::purge_all();
		if ( class_exists( 'Migrate_Lift_Activity_Logger' ) ) {
			Migrate_Lift_Activity_Logger::info(
				'cache_purge',
				$names
					/* translators: %s: Comma-separated cache plugin names. */
					? sprintf( __( 'Caches cleared after restore: %s', 'migrate-lift' ), implode( ', ', $names ) )
					: __( 'Caches cleared after restore: no cache plugins found.', 'migrate-lift' )
			);
		}
	}

	/**
	 * Keeps the current response out of page caches and CDNs.
	 */
	public static function send_nocache() {
		if ( ! headers_sent() ) {
			nocache_headers();
		}
		// DONOTCACHEPAGE is the shared constant page-cache plugins (WP Rocket, W3 Total Cache, WP Super
		// Cache, SiteGround and others) read; its name is fixed by those plugins, so it has no prefix.
		if ( ! defined( 'DONOTCACHEPAGE' ) ) {
			define( 'DONOTCACHEPAGE', true ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedConstantFound -- Cache plugin API constant.
		}
		// LiteSpeed Cache's public API hook (name owned by LiteSpeed).
		do_action( 'litespeed_control_set_nocache', 'migrate-lift' ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- Third-party cache plugin API hook.
	}

	/**
	 * wp-content paths that belong to the server rather than the site: cache drop-ins and
	 * configs that cache plugins generate for one server or domain.
	 *
	 * @return string[]
	 */
	public static function server_specific_paths() {
		return array(
			'advanced-cache.php',
			'object-cache.php',
			'db.php',
			'.litespeed_conf.dat',
			'wp-rocket-config',
			'breeze-config',
		);
	}

	/**
	 * Whether a path relative to wp-content is one of server_specific_paths() or inside one.
	 *
	 * @param string $rel Path relative to wp-content.
	 * @return bool
	 */
	public static function is_server_specific( $rel ) {
		$rel = trim( str_replace( '\\', '/', (string) $rel ), '/' );
		foreach ( self::server_specific_paths() as $path ) {
			if ( $rel === $path || 0 === strpos( $rel, $path . '/' ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Drop-ins this file knows the owner of: drop-in file => array( signature => plugin folder ).
	 * A signature is text found near the top of the drop-in.
	 *
	 * @return array<string, array<string, string>>
	 */
	public static function dropin_owners() {
		$object = array(
			'W3 Total Cache'          => 'w3-total-cache',
			'Redis Object Cache'      => 'redis-cache',
			'LiteSpeed Cache'         => 'litespeed-cache',
			'Docket Cache'            => 'docket-cache',
			'Object Cache Pro'        => 'object-cache-pro',
		);
		return array(
			'object-cache.php'   => $object,
			'advanced-cache.php' => array(
				'W3 Total Cache'           => 'w3-total-cache',
				'WP_ROCKET_ADVANCED_CACHE' => 'wp-rocket',
				'LiteSpeed Cache'          => 'litespeed-cache',
				'WP SUPER CACHE'           => 'wp-super-cache',
				'WP Super Cache'           => 'wp-super-cache',
				'Breeze'                   => 'breeze',
				'Cache Enabler'            => 'cache-enabler',
				'Hummingbird'              => 'hummingbird-performance',
				'WP Fastest Cache'         => 'wp-fastest-cache',
				'Comet Cache'              => 'comet-cache',
			),
			'db.php'             => array(
				'W3 Total Cache' => 'w3-total-cache',
				'Query Monitor'  => 'query-monitor',
			),
		);
	}

	/**
	 * After a restore keeps this server's drop-ins, disables any whose plugin the restored site no
	 * longer has: an orphaned drop-in can print errors into every admin page and AJAX response.
	 * The file is renamed to *.migrate-lift-disabled, not deleted. Unknown drop-ins are left alone.
	 *
	 * @param string|null $content_dir wp-content path (defaults to migrate_lift_content_dir()).
	 * @param string|null $plugin_dir  Plugins path (defaults to <wp-content>/plugins).
	 * @return string[] Drop-in file names that were disabled.
	 */
	public static function remove_orphaned_dropins( $content_dir = null, $plugin_dir = null ) {
		if ( ! $content_dir && function_exists( 'migrate_lift_content_dir' ) ) {
			$content_dir = migrate_lift_content_dir();
		}
		$disabled = array();
		if ( ! $content_dir || ! function_exists( 'migrate_lift_move' ) ) {
			return $disabled;
		}
		if ( ! $plugin_dir ) {
			$plugin_dir = defined( 'WP_PLUGIN_DIR' ) ? WP_PLUGIN_DIR : $content_dir . '/plugins';
		}

		foreach ( self::dropin_owners() as $file => $owners ) {
			$path = rtrim( $content_dir, '/\\' ) . '/' . $file;
			if ( ! is_file( $path ) ) {
				continue;
			}
			// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_file_get_contents
			$head = (string) @file_get_contents( $path, false, null, 0, 8192 ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
			foreach ( $owners as $signature => $plugin ) {
				if ( false === strpos( $head, $signature ) ) {
					continue;
				}
				if ( ! is_dir( rtrim( $plugin_dir, '/\\' ) . '/' . $plugin ) ) {
					// Same move helper the restore uses for wp-content (rename, or copy + delete).
					if ( migrate_lift_move( $path, $path . '.migrate-lift-disabled' ) ) {
						$disabled[] = $file;
					}
				}
				break;
			}
		}
		return $disabled;
	}

	/**
	 * Flushes the WordPress object cache. Reported only when a persistent object cache is in use.
	 *
	 * @return bool
	 */
	public static function purge_object_cache() {
		if ( ! function_exists( 'wp_cache_flush' ) ) {
			return false;
		}
		wp_cache_flush();
		return function_exists( 'wp_using_ext_object_cache' ) && wp_using_ext_object_cache();
	}

	/**
	 * Resets OPcache so restored PHP files are used immediately.
	 *
	 * @return bool
	 */
	public static function purge_opcache() {
		if ( function_exists( 'opcache_reset' ) ) {
			@opcache_reset(); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
			return true;
		}
		return false;
	}

	/**
	 * Fires a cache plugin's purge action when something listens to it.
	 *
	 * @param string $hook    Action name.
	 * @param bool   $present Treat the plugin as present even without a listener.
	 * @param mixed  ...$args Action arguments.
	 * @return bool
	 */
	private static function run_action( $hook, $present = false, ...$args ) {
		if ( ! $present && ! has_action( $hook ) ) {
			return false;
		}
		// $hook is always one of the cache plugins' own purge actions listed in providers().
		do_action( $hook, ...$args ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.DynamicHooknameFound -- Third-party cache plugin API hooks.
		return true;
	}
}
