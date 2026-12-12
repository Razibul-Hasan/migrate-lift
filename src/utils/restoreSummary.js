/**
 * Reads the names of caches a restore purged. A local restore returns them at the top level;
 * a remote (site-to-site) apply may wrap the destination's response in `data`.
 *
 * @param {Object|null} result Restore or apply response.
 * @return {string[]|null} Cache names (possibly empty), or null when the response doesn't say
 *                         (a destination running an older MigrateLift).
 */
export function cachesCleared( result ) {
	const list = result?.caches_cleared ?? result?.data?.caches_cleared;
	if ( list === undefined || list === null ) {
		return null;
	}
	return Array.isArray( list ) ? list.filter( ( name ) => typeof name === 'string' && name !== '' ) : [];
}
