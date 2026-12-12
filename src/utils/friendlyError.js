/**
 * Turns an error from the server or the browser into a plain title, a "what to do" line,
 * and the original message (shown under "Technical details").
 *
 * Errors thrown by api.js carry `code` (the WP_Error code) and `status` (the HTTP status).
 */
import { __ } from '@wordpress/i18n';

const BY_CODE = {
	preflight_blockers_exist: () => [
		__( 'Restore checks found problems', 'migrate-lift' ),
		__( 'Fix the items listed below, then run the checks again.', 'migrate-lift' ),
	],
	recovery_checkpoint_missing: () => [
		__( 'A safety snapshot is needed first', 'migrate-lift' ),
		__( 'Go back one step and create the safety snapshot, then try again.', 'migrate-lift' ),
	],
	confirmation_mismatch: () => [
		__( 'The site name doesn’t match', 'migrate-lift' ),
		__( 'Type this site’s address exactly as shown to confirm.', 'migrate-lift' ),
	],
};

const sessionExpired = () => [
	__( 'Your login session expired', 'migrate-lift' ),
	__( 'Reload the page and log in again.', 'migrate-lift' ),
];

const timedOut = () => [
	__( 'The server didn’t respond in time', 'migrate-lift' ),
	__( 'Wait a minute and try again. If it keeps happening, your host may be stopping long requests.', 'migrate-lift' ),
];

const serverError = () => [
	__( 'The server hit an error', 'migrate-lift' ),
	__( 'Check Activity for details, then try again.', 'migrate-lift' ),
];

function classify( code, status, name, message ) {
	if ( code && BY_CODE[ code ] ) {
		return BY_CODE[ code ]();
	}
	if ( status === 413 ) {
		return [
			__( 'The file is too large for this server', 'migrate-lift' ),
			__( 'Ask your host to raise the upload limit, or upload the archive over FTP to wp-content/migrate-lift-files and use Rescan.', 'migrate-lift' ),
		];
	}
	if ( status === 401 || status === 403 || code === 'rest_cookie_invalid_nonce' ) {
		return sessionExpired();
	}
	if (
		code === 'network_error' ||
		status === 502 || status === 503 || status === 504 ||
		( name === 'TypeError' && /fetch|network/i.test( message ) )
	) {
		return timedOut();
	}
	// A PHP fatal error or proxy page arrives as HTML, so reading it as JSON fails.
	if ( status >= 500 || ( name === 'SyntaxError' && /JSON/i.test( message ) ) ) {
		return serverError();
	}
	return [ __( 'Something went wrong', 'migrate-lift' ), '' ];
}

/**
 * @param {Error|{code?: string, status?: number, message?: string}|string|undefined} err
 * @return {{title: string, help: string, detail: string}} Plain-language error.
 */
export function friendlyError( err ) {
	const e = typeof err === 'string' ? { message: err } : err || {};
	const message = String( e.message || '' );
	const [ title, help ] = classify( e.code || '', Number( e.status ) || 0, e.name || '', message );
	return { title, help, detail: message };
}
