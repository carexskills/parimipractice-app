import './components';
import { installStyles, sessionReady } from './core';
import { navigate } from './app';
import { startHazards, startA11y } from './extras';
import './pages/public';
import './pages/patient';
import './pages/provider';
import './pages/admin';
import './pages/live';
import './pages/s4';
import './pages/s5';
import './pages/s7';

installStyles();
window.addEventListener('hashchange', navigate);
sessionReady().then(() => navigate()); // Section 7: an IndexedDB session loads before the first render
startHazards();
startA11y(); // Section 9: opt-in ?a11y=fixed
