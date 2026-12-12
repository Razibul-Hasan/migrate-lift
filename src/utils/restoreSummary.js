/**
 * Reads the names of caches a restore purged. A local restore returns them at the top level;
 * a remote (site-to-site) apply may wrap the destination's response in `data`.
 *
 * @param {Object|null} result Restore or apply response.
 * @return {string[]} Cache names, possibly empty.
 */
export function cachesCleared( result ) {
	const list = result?.caches_cleared ?? result?.data?.caches_cleared;
	return Array.isArray( list ) ? list.filter( ( name ) => typeof name === 'string' && name !== '' ) : [];
}
