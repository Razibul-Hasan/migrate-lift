/**
 * Admin tabs and hash routing. Older links (#schedule) still work through aliases.
 */

export const ROUTES = [ 'dashboard', 'backups', 'import', 'migrate', 'activity', 'settings' ];

/** Old or friendly names → the tab and section they now live in. */
const ALIASES = {
	schedule: { route: 'backups', section: 'schedule' },
	restore: { route: 'import', section: null },
};

/**
 * @param {string|undefined} hash Location hash or route name, e.g. "#/Backups" or "schedule".
 * @return {{route: string, section: string|null}} The tab to show and the section to scroll to.
 */
export function resolveRoute( hash ) {
	const name = String( hash || '' ).replace( /^#\/?/, '' ).toLowerCase();
	if ( ALIASES[ name ] ) {
		return { ...ALIASES[ name ] };
	}
	if ( ROUTES.includes( name ) ) {
		return { route: name, section: null };
	}
	return { route: 'dashboard', section: null };
}
