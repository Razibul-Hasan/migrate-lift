/**
 * MigrateLift Main Application
 * Integrates AppShell with lightweight hash routing, design system components, and view state.
 */
import { useState, useRef, useCallback, useEffect } from '@wordpress/element';
import { Notice } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import AppShell from './components/common/AppShell';
import DashboardView from './views/DashboardView';
import BackupsView from './views/BackupsView';
import MigrateView from './views/MigrateView';
import ImportRestoreView from './views/ImportRestoreView';
import ActivityView from './views/ActivityView';
import SettingsView from './views/SettingsView';
import { post } from './utils/api';
import { resolveRoute, routeForHashChange } from './utils/routes';

const cfg = window.migrateLift || {};

function getInitialRoute() {
	return typeof window !== 'undefined' ? resolveRoute( window.location.hash ).route : 'dashboard';
}

/** Scrolls to a section inside a tab (e.g. Automatic backups inside Backups) once it renders. */
function scrollToSection( section ) {
	if ( ! section || typeof document === 'undefined' ) {
		return;
	}
	setTimeout( () => {
		const el = document.getElementById( `ml-section-${ section }` );
		if ( el ) {
			el.scrollIntoView( { behavior: 'smooth', block: 'start' } );
		}
	}, 120 );
}

export default function App() {
	const [ currentRoute, setCurrentRoute ] = useState( getInitialRoute );
	const [ isBusy, setBusy ] = useState( false );
	const [ archives, setArchives ] = useState( cfg.archives || [] );
	const importCardRef = useRef( null );

	// Back/forward navigation and old links (#schedule) go through resolveRoute.
	useEffect( () => {
		const handleHashChange = () => {
			const target = routeForHashChange( window.location.hash );
			if ( ! target ) {
				return; // Not a tab (e.g. a WordPress skip link): keep the current screen and its state.
			}
			setCurrentRoute( target.route );
			scrollToSection( target.section );
		};
		scrollToSection( resolveRoute( window.location.hash ).section );

		window.addEventListener( 'hashchange', handleHashChange );
		return () => window.removeEventListener( 'hashchange', handleHashChange );
	}, [] );

	const handleNavigate = useCallback( ( target ) => {
		const { route, section } = resolveRoute( target );
		setCurrentRoute( route );
		const hash = section || route;
		if ( typeof window !== 'undefined' && window.location.hash !== `#${ hash }` ) {
			window.location.hash = hash; // Keeps browser back/forward between tabs.
		}
		scrollToSection( section );
	}, [] );

	const refreshArchives = useCallback( async ( newList = null ) => {
		if ( Array.isArray( newList ) ) {
			setArchives( newList );
			return;
		}
		try {
			const list = await post( 'migrate_lift_list' );
			if ( Array.isArray( list ) ) {
				setArchives( list );
			}
		} catch ( e ) {
			// Maintain current list if error occurs
		}
	}, [] );

	const handleImportArchive = useCallback( ( archiveName ) => {
		handleNavigate( 'import' );
		setTimeout( () => {
			if ( importCardRef.current ) {
				importCardRef.current.importExisting( archiveName );
			}
		}, 60 );
	}, [ handleNavigate ] );

	if ( cfg.isMultisite ) {
		return (
			<div className="migrate-lift-app">
				<div style={ { maxWidth: '720px', margin: '40px auto', padding: '24px' } }>
					<h1 style={ { fontSize: '24px', fontWeight: 800, marginBottom: '16px', color: 'var(--ml-ink)' } }>
						{ __( 'MigrateLift – WordPress Migration, Backup & Restore', 'migrate-lift' ) }
					</h1>
					<Notice status="error" isDismissible={ false }>
						{ __(
							'WordPress Multisite networks are not supported by MigrateLift. Please activate MigrateLift on a standard single-site installation.',
							'migrate-lift'
						) }
					</Notice>
				</div>
			</div>
		);
	}

	return (
		<div className="migrate-lift-app">
			<AppShell
				activeRoute={ currentRoute }
				onRouteChange={ handleNavigate }
				archivesCount={ archives.length }
			>
				{ currentRoute === 'dashboard' && (
					<DashboardView
						archives={ archives }
						onNavigate={ handleNavigate }
					/>
				) }

				{ currentRoute === 'backups' && (
					<BackupsView
						archives={ archives }
						refreshArchives={ refreshArchives }
						onImportArchive={ handleImportArchive }
						isBusy={ isBusy }
						setBusy={ setBusy }
					/>
				) }

				{ currentRoute === 'migrate' && (
					<MigrateView />
				) }

				{ currentRoute === 'import' && (
					<ImportRestoreView
						ref={ importCardRef }
						isBusy={ isBusy }
						setBusy={ setBusy }
						onImportSuccess={ () => refreshArchives() }
					/>
				) }

				{ currentRoute === 'activity' && (
					<ActivityView />
				) }

				{ currentRoute === 'settings' && (
					<SettingsView
						isBusy={ isBusy }
						setBusy={ setBusy }
					/>
				) }
			</AppShell>
		</div>
	);
}
