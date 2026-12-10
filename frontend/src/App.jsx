import { useCallback, useEffect, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { X, LockKeyhole, LogOut, Eye, EyeOff } from 'lucide-react';

import { appConfig } from './config/appConfig';
import { api } from './services/api';
import { Sidebar } from './components/Sidebar';
import { Navbar } from './components/Navbar';

import { Dashboard } from './pages/Dashboard';
import { Chat } from './pages/Chat';
import { KnowledgeBase } from './pages/KnowledgeBase';
import { Agents } from './pages/Agents';
import { Tasks } from './pages/Tasks';
import { ExecutionLogs } from './pages/ExecutionLogs';
import { Settings } from './pages/Settings';

const ACCESS_KEY_STORAGE = 'nexorix_access_key';

// Login page
function LoginPage({ onLogin }) {
  const [accessKey, setAccessKey] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (event) => {
    event.preventDefault();

    if (!accessKey.trim()) {
      setError('Please enter your workspace access key.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      await api.verifyAccessKey(accessKey.trim());

      sessionStorage.setItem(
        ACCESS_KEY_STORAGE,
        accessKey.trim()
      );

      onLogin();
    } catch (err) {
      setError(
        err.status === 401
          ? 'Invalid workspace access key.'
          : err.message || 'Unable to connect. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#080e1c',
        padding: '20px',
        color: '#ffffff',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '420px',
          padding: '36px',
          background: '#111827',
          border: '1px solid #263247',
          borderRadius: '18px',
          boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <LockKeyhole size={42} color="#818cf8" />

          <h1 style={{ margin: '16px 0 8px' }}>
            Nexorix AI Engine
          </h1>

          <p style={{ color: '#94a3b8' }}>
            Secure AI Workspace
          </p>

          <p style={{ color: '#64748b', fontSize: '14px' }}>
            RAG & AI Agent Platform
          </p>
        </div>

        <form onSubmit={handleLogin}>
          <label
            style={{
              display: 'block',
              marginBottom: '10px',
              fontSize: '14px',
            }}
          >
            Workspace Access Key
          </label>

          <div style={{ position: 'relative' }}>
            <input
              type={showPassword ? 'text' : 'password'}
              value={accessKey}
              onChange={(event) =>
                setAccessKey(event.target.value)
              }
              placeholder="Enter your access key"
              autoComplete="current-password"
              required
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '14px 45px 14px 14px',
                background: '#080e1c',
                border: '1px solid #334155',
                borderRadius: '10px',
                color: '#ffffff',
                outline: 'none',
              }}
            />

            <button
              type="button"
              aria-label={
                showPassword
                  ? 'Hide access key'
                  : 'Show access key'
              }
              onClick={() =>
                setShowPassword((prev) => !prev)
              }
              style={{
                position: 'absolute',
                right: '12px',
                top: '12px',
                border: 'none',
                background: 'transparent',
                color: '#94a3b8',
                cursor: 'pointer',
              }}
            >
              {showPassword ? (
                <EyeOff size={20} />
              ) : (
                <Eye size={20} />
              )}
            </button>
          </div>

          {error && (
            <p
              role="alert"
              style={{
                color: '#f87171',
                fontSize: '14px',
                marginTop: '12px',
              }}
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              width: '100%',
              marginTop: '22px',
              padding: '14px',
              background: '#6366f1',
              color: '#ffffff',
              border: 'none',
              borderRadius: '10px',
              fontWeight: '600',
              cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? 'Verifying...' : 'Access Workspace'}
          </button>
        </form>

        <p
          style={{
            textAlign: 'center',
            color: '#64748b',
            fontSize: '12px',
            marginTop: '24px',
          }}
        >
          Authorized team members only
        </p>
      </div>
    </div>
  );
}

// Authentication wrapper
export default function App() {
  const [authenticated, setAuthenticated] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;

    const verifySession = async () => {
      const savedKey = sessionStorage.getItem(
        ACCESS_KEY_STORAGE
      );

      try {
        if (savedKey) {
          await api.verifyAccessKey(savedKey);

          if (active) {
            setAuthenticated(true);
          }
        }
      } catch {
        if (active) {
          sessionStorage.removeItem(ACCESS_KEY_STORAGE);
          setAuthenticated(false);
        }
      } finally {
        if (active) {
          setChecking(false);
        }
      }
    };

    verifySession();

    return () => {
      active = false;
    };
  }, []);

  const handleLogout = () => {
    sessionStorage.removeItem(ACCESS_KEY_STORAGE);
    setAuthenticated(false);
  };

  if (checking) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#080e1c',
          color: '#ffffff',
        }}
      >
        Verifying workspace access...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <LoginPage
        onLogin={() => setAuthenticated(true)}
      />
    );
  }

  return <Workspace onLogout={handleLogout} />;
}

// Existing application workspace
function Workspace({ onLogout }) {
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const [theme, setTheme] = useState(
    () =>
      localStorage.getItem('nexorix_theme') ||
      appConfig.defaultTheme
  );

  const [health, setHealth] = useState(null);
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    document.documentElement.setAttribute(
      'data-theme',
      theme
    );

    localStorage.setItem('nexorix_theme', theme);
  }, [theme]);

  const addToast = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 7)}`;

    setToasts((prev) => [
      ...prev,
      { id, message, type },
    ]);

    setTimeout(() => {
      setToasts((prev) =>
        prev.filter((toast) => toast.id !== id)
      );
    }, 4500);
  }, []);

  const dismissToast = (id) => {
    setToasts((prev) =>
      prev.filter((toast) => toast.id !== id)
    );
  };

  const fetchHealth = useCallback(async () => {
    try {
      const data = await api.getHealth();
      setHealth(data);
    } catch {
      setHealth({
        status: 'offline',
        database: { connected: false },
        gemini: { configured: false },
      });
    }
  }, []);

  useEffect(() => {
    fetchHealth();
  }, [fetchHealth]);

  const currentNav =
    appConfig.navItems.find(
      (item) => item.path === location.pathname
    ) || appConfig.navItems[0];

  const toggleTheme = () => {
    setTheme((prev) =>
      prev === 'dark' ? 'light' : 'dark'
    );
  };

  return (
    <div className="app-shell">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() =>
          setCollapsed((prev) => !prev)
        }
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="main-area">
        <Navbar
          pageTitle={currentNav.label}
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenMobileMenu={() => setMobileOpen(true)}
          health={health}
          onRefreshHealth={fetchHealth}
        />

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            padding: '10px 24px',
          }}
        >
          <button
            type="button"
            onClick={onLogout}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '8px 14px',
              border: '1px solid #ef4444',
              borderRadius: '8px',
              background: 'transparent',
              color: '#ef4444',
              cursor: 'pointer',
            }}
          >
            <LogOut size={16} />
            Logout
          </button>
        </div>

        <main className="page-content">
          <Routes>
            <Route
              path="/"
              element={<Dashboard addToast={addToast} />}
            />

            <Route
              path="/chat"
              element={<Chat addToast={addToast} />}
            />

            <Route
              path="/knowledge-base"
              element={
                <KnowledgeBase addToast={addToast} />
              }
            />

            <Route
              path="/agents"
              element={<Agents addToast={addToast} />}
            />

            <Route
              path="/tasks"
              element={<Tasks addToast={addToast} />}
            />

            <Route
              path="/logs"
              element={
                <ExecutionLogs addToast={addToast} />
              }
            />

            <Route
              path="/settings"
              element={<Settings addToast={addToast} />}
            />
          </Routes>
        </main>
      </div>

      {toasts.length > 0 && (
        <div
          className="toast-container"
          aria-live="polite"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`toast ${toast.type}`}
            >
              <span>{toast.message}</span>

              <button
                type="button"
                className="btn-icon"
                onClick={() => dismissToast(toast.id)}
                style={{
                  padding: '2px',
                  border: 'none',
                }}
                aria-label="Dismiss notification"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}