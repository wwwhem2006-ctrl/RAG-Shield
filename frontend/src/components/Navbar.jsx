import { Menu, Moon, RefreshCw, Sun } from 'lucide-react';
import { appConfig } from '../config/appConfig';

export function Navbar({
  pageTitle,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
  health,
  onRefreshHealth,
}) {
  const backendOnline = health?.status === 'ok';
  const dbOnline = health?.database?.connected;
  const geminiReady = health?.gemini?.configured;

  return (
    <header className="navbar">
      <div className="navbar-left">
        <button
          type="button"
          className="btn-icon mobile-only"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
        >
          <Menu size={18} />
        </button>
        <h1 className="navbar-title">{pageTitle}</h1>
        <span className="badge badge-purple">{appConfig.domainLabel}</span>
      </div>

      <div className="navbar-right">
        <span
          className={`badge ${backendOnline ? 'badge-success' : 'badge-danger'}`}
          title="Backend API status"
        >
          API: {backendOnline ? 'Online' : 'Offline'}
        </span>

        <span
          className={`badge ${dbOnline ? 'badge-blue' : 'badge-warning'}`}
          title={
            health?.database?.lastError || 'MongoDB Atlas connection status'
          }
        >
          DB: {dbOnline ? 'Connected' : 'Unconfigured'}
        </span>

        <span
          className={`badge ${geminiReady ? 'badge-success' : 'badge-warning'}`}
          title="Google Gemini API key status"
        >
          Gemini: {geminiReady ? 'Ready' : 'No Key'}
        </span>

        <button
          type="button"
          className="btn-icon"
          onClick={onRefreshHealth}
          title="Refresh system status"
          aria-label="Refresh system status"
        >
          <RefreshCw size={15} />
        </button>

        <button
          type="button"
          className="btn-icon"
          onClick={onToggleTheme}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          aria-label="Toggle color theme"
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>
    </header>
  );
}
