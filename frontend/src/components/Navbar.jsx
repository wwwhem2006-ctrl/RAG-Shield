import { LogOut, Menu, ShieldCheck } from 'lucide-react';
import { appConfig } from '../config/appConfig';

export function Navbar({
  pageTitle,
  user,
  onLogout,
  onOpenMobileMenu,
}) {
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
        <span className="badge badge-cyan">
          <ShieldCheck size={12} />
          {appConfig.domainLabel}
        </span>
      </div>

      <div className="navbar-right">
        {user?.name && (
          <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            {user.name}
          </span>
        )}
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onLogout}
          title="Sign out"
        >
          <LogOut size={14} />
          Sign Out
        </button>
      </div>
    </header>
  );
}
