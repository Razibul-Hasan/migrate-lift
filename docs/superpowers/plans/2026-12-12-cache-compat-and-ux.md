# Cache Compatibility and Easier Admin UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Purge every detected cache after restores, keep server-specific cache files on the destination, never cache MigrateLift's own responses, and simplify the admin UI.

**Architecture:** One new PHP class, `Migrate_Lift_Cache_Compat`, owns all cache-plugin knowledge; the restore paths, export exclusions and REST/AJAX handlers call into it. On the React side, two small pure utilities (`routes.js`, `friendlyError.js`) carry the testable logic; views consume them.

**Tech Stack:** PHP 7.4+ / WordPress 6.6+, React via `@wordpress/scripts`, `node --test` with PHP executed through Local's bundled `php.exe` (see `findPhpBinary()` in `tests/large-backup-import.test.js`).

**Spec:** `docs/superpowers/specs/2026-12-12-cache-compat-and-ux-design.md`

## Global Constraints

- Prefixes: `migrate_lift_` functions/hooks, `Migrate_Lift_` classes, text domain `migrate-lift`.
- No hard dependency on any cache plugin: every call guarded by `function_exists` / `class_exists` / `has_action`.
- A purge failure must never fail or roll back a restore: each provider in its own `try { } catch ( Throwable $e ) { }`.
- Keep the current design system (classes `ml-*`, existing components); no new npm dependencies.
- PHP tests skip (return early) when no PHP binary is found, matching existing tests.

## Review Focus

1. A cache plugin's purge function exists but throws/fatals (e.g. W3TC with a broken config): other providers still run and the restore still reports success. → Task 1 test `one_failing_provider_does_not_stop_others`.
2. The deferred purge flag exists but the purge fatals on the next request: the flag must already be deleted so it can't loop on every page load. → Task 1 test `deferred_flag_deleted_before_purge`.
3. Destination has no `object-cache.php` but the archive has one: restore must not drop it in (the old server's Redis may not exist). → Task 2 test `drop_ins_protected`.
4. `sync_managed` restore mode must not *delete* the destination's own `advanced-cache.php` / `object-cache.php`. → Task 2 test (same, delete branch).
5. A pre-existing hash link `#schedule` (bookmarks, docs) must still land on the schedule settings. → Task 5 test `schedule_alias`.

---

### Task 1: `Migrate_Lift_Cache_Compat` class

**Files:**
- Create: `includes/class-migrate-lift-cache-compat.php`
- Modify: `migrate-lift.php` (require after `class-migrate-lift-activity-logger.php`; `add_action( 'init', array( 'Migrate_Lift_Cache_Compat', 'maybe_run_deferred_purge' ), 99 )`)
- Test: `tests/cache-compat.test.js`

**Interfaces:**
- Produces:
  - `Migrate_Lift_Cache_Compat::purge_all(): string[]` — names of caches purged, in provider order, deduplicated.
  - `Migrate_Lift_Cache_Compat::providers(): array` — `array<string name, callable detect_and_purge>`; each callable returns `bool` (true = present and purged). Filterable via `migrate_lift_cache_providers`. After providers run, `do_action( 'migrate_lift_purge_caches', $purged )`.
  - `Migrate_Lift_Cache_Compat::schedule_deferred_purge(): void` — writes `migrate_lift_private_dir( 'cache-purge.flag' )`.
  - `Migrate_Lift_Cache_Compat::maybe_run_deferred_purge(): void` — if flag exists: delete flag, `purge_all()`, `Migrate_Lift_Activity_Logger::info( 'cache_purge', 'Caches cleared after restore: ' . implode( ', ', $names ) )` (or "no cache plugins found").
  - `Migrate_Lift_Cache_Compat::send_nocache(): void` — `nocache_headers()` if headers not sent, `define( 'DONOTCACHEPAGE', true )` if undefined, `do_action( 'litespeed_control_set_nocache', 'migrate-lift' )`.
  - `Migrate_Lift_Cache_Compat::server_specific_paths(): string[]` — exactly `advanced-cache.php`, `object-cache.php`, `db.php`, `.litespeed_conf.dat`, `wp-rocket-config`, `breeze-config` (relative to wp-content).
  - `Migrate_Lift_Cache_Compat::is_server_specific( string $rel ): bool` — `$rel` relative to wp-content, forward slashes; true for an exact file match or anything under a listed folder.

Provider table (name → detection → purge):

| Name | Detect | Purge |
| --- | --- | --- |
| Object cache | `function_exists( 'wp_cache_flush' )` | `wp_cache_flush()`; name reported only if `wp_using_ext_object_cache()` |
| OPcache | `function_exists( 'opcache_reset' )` | `@opcache_reset()` (not reported as a name) |
| WP Rocket | `function_exists( 'rocket_clean_domain' )` | `rocket_clean_domain()`, then `rocket_clean_minify()` and `rocket_generate_config_file()` if they exist |
| LiteSpeed Cache | `defined( 'LSCWP_V' ) \|\| has_action( 'litespeed_purge_all' )` | `do_action( 'litespeed_purge_all' )` |
| W3 Total Cache | `function_exists( 'w3tc_flush_all' )` | `w3tc_flush_all()` |
| SiteGround Optimizer | `function_exists( 'sg_cachepress_purge_everything' )` | same |
| Autoptimize | `class_exists( 'autoptimizeCache' )` | `autoptimizeCache::clearall()` |
| Cloudflare | `class_exists( '\CF\WordPress\Hooks' )` | `( new \CF\WordPress\Hooks() )->purgeCacheEverything()` |
| WP Super Cache | `function_exists( 'wp_cache_clear_cache' )` | same |
| WP Fastest Cache | `has_action( 'wpfc_clear_all_cache' )` | `do_action( 'wpfc_clear_all_cache', true )` |
| Breeze | `has_action( 'breeze_clear_all_cache' )` | `do_action( 'breeze_clear_all_cache' )` |
| Cache Enabler | `has_action( 'cache_enabler_clear_complete_cache' )` | same `do_action` |
| Hummingbird | `has_action( 'wphb_clear_page_cache' )` | same `do_action` |
| Nginx Helper | `has_action( 'rt_nginx_helper_purge_all' )` | same `do_action` |
| Comet Cache | `class_exists( 'comet_cache' )` | `comet_cache::clear()` |
| WP Engine | `class_exists( 'WpeCommon' )` | `WpeCommon::purge_memcached()`, `WpeCommon::purge_varnish_cache()` (each if `method_exists`) |

- [ ] **Step 1: Write the failing tests** in `tests/cache-compat.test.js`. Each runs a PHP script via `spawnSync( php, [ '-r', script ] )` that defines minimal stubs (`__`, `has_action`/`do_action`/`add_action`/`apply_filters` backed by a global array, `nocache_headers`, `migrate_lift_private_dir` → temp dir, `Migrate_Lift_Activity_Logger::info` recorder), requires the class, and prints JSON.
  - `detects_each_plugin`: stub `rocket_clean_domain`, `w3tc_flush_all`, `sg_cachepress_purge_everything`, class `autoptimizeCache`, `do_action('litespeed_purge_all')` listener; assert `purge_all()` returns `['WP Rocket','LiteSpeed Cache','W3 Total Cache','SiteGround Optimizer','Autoptimize']` and each stub's call counter is 1.
  - `no_plugins_returns_empty`: no stubs (except `wp_cache_flush`, `wp_using_ext_object_cache` → false) → `[]`.
  - `one_failing_provider_does_not_stop_others`: `w3tc_flush_all` throws `Exception`; result still contains `WP Rocket` and `Autoptimize`, no exception escapes.
  - `deferred_flag_deleted_before_purge`: schedule, then a provider that asserts `! file_exists( flag )` during purge; after `maybe_run_deferred_purge()` the flag is gone and logger recorded one `cache_purge` entry; a second call logs nothing.
  - `server_specific_paths`: `is_server_specific` true for `object-cache.php`, `advanced-cache.php`, `db.php`, `.litespeed_conf.dat`, `wp-rocket-config/example.com.php`, `breeze-config/x.php`; false for `plugins/wp-rocket/inc/x.php`, `uploads/object-cache.php`.
  - `nocache_defines_donotcachepage`: after `send_nocache()`, `DONOTCACHEPAGE` is defined and the `litespeed_control_set_nocache` action fired once.
- [ ] **Step 2: Run** `node --test tests/cache-compat.test.js` → FAIL (class file missing).
- [ ] **Step 3: Implement** `includes/class-migrate-lift-cache-compat.php` per the Interfaces and provider table; register in `migrate-lift.php`.
- [ ] **Step 4: Run** `node --test tests/cache-compat.test.js` → PASS; `npm run lint:php` → no errors.
- [ ] **Step 5: Commit** `git add includes/class-migrate-lift-cache-compat.php migrate-lift.php tests/cache-compat.test.js` — "Add cache plugin compatibility layer".

### Task 2: Use the layer in every restore path and protect server-specific files

**Files:**
- Modify: `includes/rest-api.php` (`migrate_lift_rest_restore_execute`, success branch — also covers `/remote/apply`, which delegates to it)
- Modify: `includes/class-migrate-lift-database-replacement-engine.php` (cutover, lines ~603-609: replace inline flush with `Migrate_Lift_Cache_Compat::purge_all()`)
- Modify: `includes/import.php` (`migrate_lift_import_swap` step 4 → `purge_all()`; steps 1–2 leave `is_server_specific()` items in place on the destination and skip them from the archive; `migrate_lift_cleanup_step` calls `purge_all()` before deleting state)
- Modify: `includes/class-migrate-lift-file-replacement-engine.php` (`is_protected_path`: return true when `Migrate_Lift_Cache_Compat::is_server_specific( $sub )`)
- Test: `tests/cache-compat.test.js` (append)

**Interfaces:**
- Consumes: Task 1 `purge_all()`, `schedule_deferred_purge()`, `is_server_specific()`.
- Produces: `restore/execute` and `remote/apply` success JSON gains `caches_cleared: string[]`. Order in the success branch: `$caches = purge_all(); schedule_deferred_purge();` both inside a `try/catch ( Throwable )` that falls back to `array()`.

- [ ] **Step 1: Write failing tests**
  - `drop_ins_protected` (PHP-executed): require file-replacement engine + cache compat with stubs; assert `is_protected_path( 'wp-content/object-cache.php' )`, `'wp-content/advanced-cache.php'`, `'wp-content/wp-rocket-config/a.php'` are true and `'wp-content/plugins/akismet/akismet.php'` is false. Because both the overwrite and the `sync_managed` delete branch already check `is_protected_path`, this covers Review Focus 3 and 4.
  - `restore_execute_reports_caches` (source contract, like existing tests): the `migrate_lift_rest_restore_execute` body contains `Migrate_Lift_Cache_Compat::purge_all()`, `schedule_deferred_purge()` and `'caches_cleared'`.
  - `no_inline_flush_left`: `class-migrate-lift-database-replacement-engine.php` and `import.php` no longer contain `sg_cachepress_purge_everything` or a bare `wp_cache_flush();` — they call `Migrate_Lift_Cache_Compat::purge_all()`.
  - `legacy_swap_skips_server_specific`: `migrate_lift_import_swap` body contains `is_server_specific`.
- [ ] **Step 2: Run** `node --test tests/cache-compat.test.js` → the 4 new tests FAIL.
- [ ] **Step 3: Implement** the edits listed under Files.
- [ ] **Step 4: Run** `npm test` → all PASS (existing `file-replacement-engine.test.js` and `restore-preflight-recovery.test.js` included); `npm run lint:php` clean.
- [ ] **Step 5: Commit** — "Purge all caches after restores and keep server cache files".

### Task 3: Export exclusions and no-cache responses

**Files:**
- Modify: `includes/export.php` (`migrate_lift_is_excluded` default list)
- Modify: `includes/class-migrate-lift-compression.php` (`DEFAULT_CACHE_RULES`)
- Modify: `includes/class-migrate-lift-backup-engine.php` (default exclusion list near line 77)
- Modify: `includes/rest-api.php` (one `rest_pre_dispatch`-time hook: when the route starts with `/migrate-lift/v1/`, call `Migrate_Lift_Cache_Compat::send_nocache()`)
- Modify: `includes/admin.php` (the shared AJAX wrapper that runs the `wp_ajax_migrate_lift_*` handlers calls `send_nocache()` first)
- Test: `tests/cache-compat.test.js` (append)

**Interfaces:**
- Consumes: Task 1 `send_nocache()`.
- Added exclusions (all three lists): `wp-rocket-config`, `breeze-config`, `et-cache`, `wphb-cache`, `wphb-logs`, `endurance-page-cache`.

- [ ] **Step 1: Write failing tests**
  - `export_excludes_generated_cache_dirs` (PHP-executed): require `export.php` with stubs (`apply_filters` returning the default, `MIGRATE_LIFT_STORE` defined); `migrate_lift_is_excluded()` true for each added folder and `wp-rocket-config/example.com.php`; false for `plugins/wp-rocket/wp-rocket.php` and `uploads/2026/12/a.jpg`.
  - `compression_and_backup_lists_match` (source contract): each added name appears in `DEFAULT_CACHE_RULES` and in the backup engine default list.
  - `rest_and_ajax_send_nocache` (source contract): `rest-api.php` and `admin.php` both contain `Migrate_Lift_Cache_Compat::send_nocache()`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npm test`, `npm run lint:php` → PASS.
- [ ] **Step 5: Commit** — "Skip generated cache folders on export and never cache MigrateLift responses".

### Task 4: Readable errors

**Files:**
- Create: `src/utils/friendlyError.js`
- Modify: `src/utils/api.js` (`executeRestoreWizard` and the other `getRestUrl(...)` fetch helpers: thrown `Error` gets `err.code = json.code`, `err.status = res.status`; network failures (`TypeError` from `fetch`) rethrown with `err.code = 'network_error'`)
- Test: `tests/friendly-error.test.js`

**Interfaces:**
- Produces: `export function friendlyError( err: Error|{code,status,message} ): { title: string, help: string, detail: string }`. `detail` is always the original message. Mapping (exact copy):

| Match | title | help |
| --- | --- | --- |
| code `preflight_blockers_exist` | Restore checks found problems | Fix the items listed below, then run the checks again. |
| code `recovery_checkpoint_missing` | A safety snapshot is needed first | Go back one step and create the safety snapshot, then try again. |
| code `confirmation_mismatch` | The site name doesn't match | Type this site's address exactly as shown to confirm. |
| status 413 | The file is too large for this server | Ask your host to raise the upload limit, or upload the archive over FTP to wp-content/migrate-lift-files and use Rescan. |
| status 401/403, code `rest_cookie_invalid_nonce` | Your login session expired | Reload the page and log in again. |
| code `network_error` or status 502/503/504 | The server didn't respond in time | Wait a minute and try again. If it keeps happening, your host may be stopping long requests. |
| status ≥ 500 (other) | The server hit an error | Check Activity for details, then try again. |
| anything else | Something went wrong | (empty) |

- [ ] **Step 1: Write failing tests** in `tests/friendly-error.test.js` (`require( '../src/utils/friendlyError.js' )`): one assertion per table row on `title`, plus `detail === original message` and unknown input → `title 'Something went wrong'`, `help ''`.
- [ ] **Step 2: Run** `node --test tests/friendly-error.test.js` → FAIL.
- [ ] **Step 3: Implement** `friendlyError.js` (strings wrapped in `__( …, 'migrate-lift' )`) and the `api.js` error decoration.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** — "Add readable error messages".

### Task 5: Fewer tabs (Schedule inside Backups) and route aliases

**Files:**
- Create: `src/utils/routes.js`
- Modify: `src/App.js` (use `resolveRoute`; render `ScheduleView` no longer as a route; after navigating with a `section`, scroll `document.getElementById( 'ml-section-' + section )` into view)
- Modify: `src/components/common/AppShell.js` (tabs: Overview, Backups, Restore, Migrate, Activity, Settings — remove Schedule, rename "Import & Restore" → "Restore", "Migrate Site" → "Migrate")
- Modify: `src/views/BackupsView.js` (render `<ScheduleView embedded />` inside `<section id="ml-section-schedule">` titled "Automatic backups" below the backups list)
- Modify: `src/views/ScheduleView.js` (`embedded` prop hides its `PageHeader`)
- Modify: `src/views/DashboardView.js` (links to `'schedule'` now go to `'schedule'` — resolved by the alias; no code change needed beyond confirming)
- Test: `tests/routes.test.js`

**Interfaces:**
- Produces: `export const ROUTES = [ 'dashboard','backups','import','migrate','activity','settings' ]`; `export function resolveRoute( hash: string ): { route: string, section: string|null }` — strips `#`, `/`, lowercases; `schedule` → `{ route: 'backups', section: 'schedule' }`; `restore` → `{ route: 'import', section: null }`; unknown/empty → `{ route: 'dashboard', section: null }`.

- [ ] **Step 1: Write failing tests**: `schedule_alias` (`resolveRoute('#schedule')` → backups/schedule), `restore_alias`, `case_and_slash` (`'#/Backups'` → backups), `unknown_falls_back` (`'#nope'`, `''`) and `ROUTES` excludes `'schedule'`.
- [ ] **Step 2: Run** `node --test tests/routes.test.js` → FAIL.
- [ ] **Step 3: Implement** `routes.js` and the view changes.
- [ ] **Step 4: Run** `npm test`, `npm run build` → PASS, build succeeds.
- [ ] **Step 5: Commit** — "Fold Schedule into Backups and simplify tabs".

### Task 6: Overview start page

**Files:**
- Modify: `src/views/DashboardView.js` (replace the header's Import/Create buttons and the "Quick actions" `SectionCard` with an action-card row directly under the status header)
- Modify: `src/styles/app.css` (`.ml-start-actions` grid: 3 columns ≥ 960px, 1 column below; `.ml-start-card` uses existing tokens `--ml-ink`, border/radius of `.ml-metric-card`)

**Interfaces:**
- Cards (exact copy, in order): **Back up now** — "Save your database and files in one archive." → `backups`; **Move this site** — "Send this site to another server or domain." → `migrate`; **Restore a backup** — "Upload an archive or roll back to an earlier one." → `import`. Each card is a `<button type="button" className="ml-start-card">` with icon (`IconBackup`, `IconMigrate`, `IconImport`), title, description.

- [ ] **Step 1:** Implement; keep the stats strip, recent backups, activity, live job card and protection summary.
- [ ] **Step 2: Run** `npm test` (existing `dashboard.test.js`) and `npm run build` → PASS.
- [ ] **Step 3: Commit** — "Add start actions to Overview".

### Task 7: Restore success screen and friendly errors in the wizards

**Files:**
- Modify: `src/components/restore/RestoreWizard.js` (completion card, ~line 843; catch blocks at ~138/155/171/229)
- Modify: `src/components/migrate/MigrationWizard.js` (catch blocks; its final step's checklist at ~1276)
- Modify: `src/views/BackupsView.js`, `src/views/ImportRestoreView.js` (catch blocks)

**Interfaces:**
- Consumes: Task 2 `caches_cleared`; Task 4 `friendlyError()`.
- Error display: wizards store `friendlyError( err )` and render `InlineNotice status="error" title={ title }` with `help` as the body and `detail` in a `<details>` "Technical details".
- Success screen adds, under the checkpoint grid: a "Caches cleared" row — the names joined with ", ", or "No cache plugins found" when empty; then a "Next steps" list (exact copy): "Open your site and check a few pages." / "Log in again if you're asked to." / "If links show 'Page not found', go to Settings → Permalinks and click Save." The MigrationWizard's existing checklist uses the same three lines.

- [ ] **Step 1:** Implement.
- [ ] **Step 2: Run** `npm test`, `npm run build` → PASS (existing `migration-wizard.test.js` and `restore-preflight-recovery.test.js` still green; update any copy assertions they hold for replaced strings).
- [ ] **Step 3: Commit** — "Show cleared caches and readable errors in restore and migrate".

### Task 8: Full verification and live cache-plugin check

- [ ] **Step 1: Run** `npm test` → all pass; `npm run lint:php` → no errors; `npm run build` → compiled.
- [ ] **Step 2: Live check** (needs the Local site running and WP-CLI from Local's site shell): for each of WP Rocket, LiteSpeed Cache, W3 Total Cache, SiteGround Optimizer, Autoptimize, Redis Object Cache, Cloudflare — activate it alone, create a backup, restore it, and confirm: restore succeeds, `caches_cleared` names the plugin, Activity shows the deferred "Caches cleared after restore" entry, and `wp-content/advanced-cache.php`/`object-cache.php` are unchanged by the restore. Record results in the hand-off message. If no shell is available, report this step as not run.
- [ ] **Step 3: Bump** version to 1.1.0 in `migrate-lift.php` header + constant, `package.json`, `readme.txt` (Stable tag + changelog entry listing cache compatibility and UI changes), README badge. Commit — "Release 1.1.0".
