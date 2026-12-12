/**
 * PageHeader Component
 * Standard page title row with optional overline, description, and action buttons.
 * `level` 2 renders a section heading (used when a page is embedded in another page).
 */

export default function PageHeader( {
	title,
	overline,
	description,
	actions,
	level = 1,
	className = '',
} ) {
	const Heading = 2 === level ? 'h2' : 'h1';
	return (
		<div className={ `ml-page-header ${ 2 === level ? 'ml-page-header-sub' : '' } ${ className }`.replace( /\s+/g, ' ' ).trim() }>
			<div className="ml-page-header-text">
				{ overline && <div className="ml-page-header-overline">{ overline }</div> }
				<Heading className="ml-page-header-title">{ title }</Heading>
				{ description && <p className="ml-page-header-desc">{ description }</p> }
			</div>
			{ actions && <div className="ml-page-header-actions">{ actions }</div> }
		</div>
	);
}
