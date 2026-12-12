/**
 * ErrorBody Component
 * Content for an error notice: a plain title and what to do, with the server's own message
 * under "Technical details". Unknown errors show the message itself.
 */
import { __ } from '@wordpress/i18n';
import { friendlyError } from '../../utils/friendlyError';

export default function ErrorBody( { error } ) {
	if ( ! error ) {
		return null;
	}
	const { title, help, detail } = friendlyError( error );

	if ( ! help ) {
		return <span className="ml-error-body-detail">{ detail || title }</span>;
	}

	return (
		<div className="ml-error-body">
			<strong className="ml-error-body-title">{ title }</strong>
			<p className="ml-error-body-help">{ help }</p>
			{ detail && (
				<details className="ml-error-body-details">
					<summary>{ __( 'Technical details', 'migrate-lift' ) }</summary>
					<code>{ detail }</code>
				</details>
			) }
		</div>
	);
}
