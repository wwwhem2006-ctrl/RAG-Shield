import { NavLink } from 'react-router-dom';
import {
  BarChart3,
  FolderLock,
  LayoutDashboard,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Shield,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import { appConfig } from '../config/appConfig';

const ICON_MAP = {
  LayoutDashboard,
  UploadCloud,
  ShieldCheck,
  MessageSquare,
  FolderLock,
  BarChart3,
  Settings,
};

export function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) {
  return (
    <aside
      className={`sidebar ${collapsed ? 'collapsed' : ''} ${
        mobileOpen ? 'mobile-open' : ''
      }`}
    >
      <div className="sidebar-header">
        <div className="brand-group">
          <div className="brand-mark">
            <Shield size={19} />
          </div>
          {!collapsed && (
            <div className="brand-text">
              <span className="brand-title">{appConfig.appName}</span>
              <span className="brand-subtitle">Trust-Aware RAG</span>
            </div>
          )}
        </div>

        <button
          type="button"
          className="btn-icon"
          onClick={mobileOpen ? onCloseMobile : onToggleCollapse}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label="Toggle sidebar"
        >
          {mobileOpen ? (
            <X size={16} />
          ) : collapsed ? (
            <PanelLeftOpen size={16} />
          ) : (
            <PanelLeftClose size={16} />
          )}
        </button>
      </div>

      <nav className="sidebar-nav" aria-label="Main navigation">
        {appConfig.navItems.map((item) => {
          const IconComponent = ICON_MAP[item.icon] || LayoutDashboard;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              onClick={onCloseMobile}
              className={({ isActive }) =>
                `nav-link ${isActive ? 'active' : ''}`
              }
              title={collapsed ? item.label : undefined}
            >
              <IconComponent size={18} style={{ flexShrink: 0 }} />
              {!collapsed && <span>{item.label}</span>}
            </NavLink>
          );
        })}
      </nav>

      {!collapsed && (
        <div className="sidebar-footer">
          <div style={{ fontWeight: 600, color: 'var(--accent-cyan)' }}>
            {appConfig.domainLabel}
          </div>
          <div style={{ color: 'var(--text-muted)', marginTop: '2px' }}>
            Verified Evidence Engine
          </div>
        </div>
      )}
    </aside>
  );
}
