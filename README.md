<div align="center">

<img src="assets/images/logo.png" alt="MigrateLift logo" width="96" height="96" />

# MigrateLift

**WordPress migration, backup & restore, made simple.**

Move a site to a new host or domain, back it up, restore it, or clone it to staging, all from your WordPress dashboard.

![Version](https://img.shields.io/badge/version-1.0.3-1a6fe8)
![WordPress](https://img.shields.io/badge/WordPress-6.6%2B-21759b)
![PHP](https://img.shields.io/badge/PHP-7.4%2B-777bb4)
![License](https://img.shields.io/badge/license-GPLv2%2B-green)

[Documentation](https://bestwebexpert.com/migrate-lift/) · [Video Tutorial](https://youtu.be/_j4BCOmvWJE) · [Hire an Expert](https://bestwebexpert.com/)

</div>

---

## Features

- **Site migration:** move to a new host or domain with an export/import archive, or a direct site-to-site transfer over HTTPS.
- **Backup & export:** the database and `wp-content` in one `.tgz` or `.zip` archive, streamed with a time budget so it copes with low memory and timeouts.
- **Import & restore:** preflight checks, a safety snapshot, staged file replacement and database table swapping.
- **Cache plugin compatibility:** after a restore or migration, caches are cleared for WP Rocket, LiteSpeed Cache, W3 Total Cache, SiteGround Optimizer, Autoptimize, Cloudflare, WP Super Cache, WP Fastest Cache, Breeze, Cache Enabler, Hummingbird, Nginx Helper, Comet Cache, WP Engine and object caches such as Redis. The destination server's own cache drop-ins are kept.
- **Automatic URL & path replacement:** safe for PHP-serialized data.
- **Scheduled backups:** daily backups through WP-Cron with rolling retention.
- **Chunked uploads:** large archives upload in chunks and resume if interrupted.
- **Secure transfers:** single-use pairing keys, HMAC-SHA256 request signing, replay and SSRF protection, and SHA-256 integrity checks.
- **Modern admin UI:** React screens built with `@wordpress/components`.

## Quick start

1. Install and activate MigrateLift on both sites.
2. Open **MigrateLift** in the WordPress admin menu.
3. Choose **Back up now** to create and download an archive, or **Move this site** for a direct transfer.
4. On the destination site, open the **Restore** tab and upload the archive.
5. Review the checks, confirm the restore, then follow the next steps on the success screen.

> **Warning:** a restore replaces data on the destination site. Keep a separate verified backup before restoring or migrating a production site. Multisite is not supported.

## Development

> `build/` is not tracked in git and the plugin loads its admin screens from it. Run `npm install && npm run build` after cloning, and again after pulling changes to `src/`.

| Command | What it does |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run build` | Production build with `@wordpress/scripts` |
| `npm run start` | Watch mode |
| `npm test` | Run the test suite |
| `npm run lint:php` | PHP syntax check |
| `npm run plugin-zip` | Create `migrate-lift.zip` for WordPress.org or dashboard upload |

### Project structure

```
migrate-lift.php      Plugin bootstrap, activation and deactivation
uninstall.php         Cleanup on delete
includes/             PHP: engines (backup, import, restore, transfer, scheduler), REST API, admin
src/                  React admin app (views, components, utils, styles)
build/                Compiled assets (generated, not tracked)
tests/                Node and PHP tests
readme.txt            WordPress.org readme
```

### Cache compatibility hooks

`Migrate_Lift_Cache_Compat` (`includes/class-migrate-lift-cache-compat.php`) clears caches after every restore, then again on the next request with the restored site's plugins loaded.

| Hook | Type | Use |
| --- | --- | --- |
| `migrate_lift_cache_providers` | filter | Add or remove cache providers: an array of `name => callable`. The callable purges and returns `true` when that cache was present. |
| `migrate_lift_purge_caches` | action | Runs after MigrateLift purged caches; receives the names of the caches cleared. |
| `migrate_lift_exclude` | filter | Paths inside `wp-content` left out of exports. |

### Conventions

| Item | Value |
| --- | --- |
| Slug / text domain | `migrate-lift` |
| PHP prefixes | `migrate_lift_` functions and hooks, `Migrate_Lift_` classes, `MIGRATE_LIFT_` constants |
| JS global | `migrateLift` |
| CSS / handle prefix | `migrate-lift-` |
| REST namespace | `migrate-lift/v1` |

## Changelog

### 1.0.3

- **New:** cache plugin compatibility. Caches are cleared after every restore or migration, and again on the next page load with the restored site's own plugins.
- **New:** success screens list the caches that were cleared and the next steps.
- **New:** the Overview opens with three start actions: Back up now, Move this site, Restore a backup.
- **Improved:** restores keep the destination server's cache drop-ins and switch off any whose plugin the restored site lacks.
- **Improved:** fewer tabs (Schedule is now "Automatic backups" inside Backups; "Import & Restore" is now "Restore").
- **Improved:** error messages explain what went wrong and what to do; destination-site errors are labelled as such.
- **Improved:** exports skip more generated cache folders, and MigrateLift responses are never cached by page caches or CDNs.
- **Fixed:** a restore-check request that failed showed nothing; WordPress skip links reset the screen mid-restore.

### 1.0.2

- MigrateLift now appears as its own top-level menu in the WordPress admin.

### 1.0.1

- Updated the dashboard icon and header navigation, added a Hire an Expert link, fixed the backup drawer starting backups in a loop, and stored job data as plain JSON.

### 1.0.0

- Initial public release.

The WordPress.org changelog is in [readme.txt](readme.txt).

## Support

Questions or a complex migration? See the [documentation](https://bestwebexpert.com/migrate-lift/), open an issue, or contact [Best Web Expert](https://bestwebexpert.com/) for optional professional help.

## License

GPLv2 or later. See https://www.gnu.org/licenses/gpl-2.0.html.
