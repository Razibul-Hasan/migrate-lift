/**
 * AfterRestore Component
 * Shown on restore and migration success screens: which caches were cleared, and what to check next.
 */
import { __ } from '@wordpress/i18n';
import { cachesCleared } from '../../utils/restoreSummary';

export default function AfterRestore( { result, extraSteps = [] } ) {
	const caches = cachesCleared( result );
	const steps = [
		__( 'Open your site and check a few pages.', 'migrate-lift' ),
		__( 'Log in again if you’re asked to.', 'migrate-lift' ),
		__( 'If links show “Page not found”, go to Settings → Permalinks and click Save.', 'migrate-lift' ),
		...extraSteps,
	];

	return (
		<div className="ml-after-restore">
			{ caches !== null && (
				<dl className="ml-kv-list">
					<div className="ml-kv-row">
						<dt>{ __( 'Caches cleared', 'migrate-lift' ) }</dt>
						<dd>
							<span className={ `ml-kv-dot ${ caches.length ? 'success' : 'neutral' }` } aria-hidden="true" />
							{ caches.length ? caches.join( ', ' ) : __( 'No cache plugins found', 'migrate-lift' ) }
						</dd>
					</div>
				</dl>
			) }
			<div className="ml-after-restore-steps">
				<strong>{ __( 'Next steps', 'migrate-lift' ) }</strong>
				<ol>
					{ steps.map( ( step ) => <li key={ step }>{ step }</li> ) }
				</ol>
			</div>
		</div>
	);
}
