import { useCallback, useEffect, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, Shield, UserPlus, X } from 'lucide-react';

import { appConfig } from './config/appConfig';
import { ACCESS_KEY_STORAGE, api } from './services/api';
import { Sidebar } from './components/Sidebar';
import { Navbar } from './components/Navbar';

import { Dashboard } from './pages/Dashboard';
import { DocumentUpload } from './pages/DocumentUpload';
import { VerificationResults } from './pages/VerificationResults';
import { Chat } from './pages/Chat';
import { DocumentLibrary } from './pages/DocumentLibrary';
import { EvaluationDashboard } from './pages/EvaluationDashboard';
import { Settings } from './pages/Settings';

function AuthScreen({ onAuthenticated }) {
  const [authTab, setAuthTab] = useState('login'); // 'login' | 'register' | 'key'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accessKey, setAccessKey] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      if (authTab === 'register') {
        const res = await api.register({ name, email, password });
        sessionStorage.setItem(ACCESS_KEY_STORAGE, res.token);
        onAuthenticated(res.user);
      } else if (authTab === 'login') {
        const res = await api.login({ email, password });
        sessionStorage.setItem(ACCESS_KEY_STORAGE, res.token);
        onAuthenticated(res.user);
      } else {
        const res = await api.verifyAccessKey(accessKey.trim());
        sessionStorage.setItem(ACCESS_KEY_STORAGE, res.token || accessKey.trim());
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err.message || 'Authentication failed. Please check your credentials.');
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
        padding: '20px',
      }}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: '440px',
          padding: '32px',
          borderColor: 'rgba(0, 212, 255, 0.35)',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '22px' }}>
          <div
            style={{
              width: '54px',
              height: '54px',
              margin: '0 auto 14px',
              borderRadius: '14px',
              background: 'linear-gradient(135deg, rgba(0, 123, 255, 0.25), rgba(0, 212, 255, 0.2))',
              border: '1px solid rgba(0, 212, 255, 0.45)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent-cyan)',
            }}
          >
            <Shield size={28} />
          </div>
          <h1 style={{ margin: '0 0 6px', fontSize: '24px' }}>RAG Shield</h1>
          <p style={{ margin: 0, color: 'var(--accent-cyan)', fontSize: '13px', fontWeight: 500 }}>
            {appConfig.appTagline}
          </p>
        </div>

        <div className="mode-tabs" style={{ display: 'flex', marginBottom: '18px' }}>
          <button
            type="button"
            className={`mode-tab ${authTab === 'login' ? 'active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => { setAuthTab('login'); setError(''); }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`mode-tab ${authTab === 'register' ? 'active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => { setAuthTab('register'); setError(''); }}
          >
            Create Account
          </button>
          <button
            type="button"
            className={`mode-tab ${authTab === 'key' ? 'active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => { setAuthTab('key'); setError(''); }}
          >
            Access Key
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {authTab === 'register' && (
            <div>
              <label style={{ display: 'block', fontSize: '12px', marginBottom: '5px', color: 'var(--text-secondary)' }}>
                Full Name
              </label>
              <input
                type="text"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jane Doe"
                required
              />
            </div>
          )}

          {(authTab === 'login' || authTab === 'register') && (
            <>
              <div>
                <label style={{ display: 'block', fontSize: '12px', marginBottom: '5px', color: 'var(--text-secondary)' }}>
                  Email Address
                </label>
                <input
                  type="email"
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="analyst@organization.org"
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', marginBottom: '5px', color: 'var(--text-secondary)' }}>
                  Password
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showSecret ? 'text' : 'password'}
                    className="input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    required
                    style={{ paddingRight: '40px' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((p) => !p)}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '9px',
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    {showSecret ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>
            </>
          )}

          {authTab === 'key' && (
            <div>
              <label style={{ display: 'block', fontSize: '12px', marginBottom: '5px', color: 'var(--text-secondary)' }}>
                Workspace Access Key
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showSecret ? 'text' : 'password'}
                  className="input"
                  value={accessKey}
                  onChange={(e) => setAccessKey(e.target.value)}
                  placeholder="Enter workspace access key"
                  required
                  style={{ paddingRight: '40px' }}
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((p) => !p)}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '9px',
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  {showSecret ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="alert alert-danger" style={{ marginBottom: 0, padding: '10px 12px' }}>
              {error}
            </div>
          )}

          <button type="submit" className="btn btn-lime" disabled={loading} style={{ marginTop: '6px', width: '100%' }}>
            {authTab === 'register' ? <UserPlus size={16} /> : <KeyRound size={16} />}
            {loading
              ? 'Authenticating...'
              : authTab === 'register'
                ? 'Create Secure Workspace'
                : 'Enter RAG Shield'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    const saved = sessionStorage.getItem(ACCESS_KEY_STORAGE);
    if (!saved) {
      setChecking(false);
      return undefined;
    }

    api
      .verifyAccessKey(saved)
      .then((res) => {
        if (active) setUser(res.user || { id: 'workspace-admin', name: 'Workspace User' });
      })
      .catch(() => {
        sessionStorage.removeItem(ACCESS_KEY_STORAGE);
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleLogout = () => {
    sessionStorage.removeItem(ACCESS_KEY_STORAGE);
    setUser(null);
  };

  if (checking) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        Loading RAG Shield...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={(u) => setUser(u)} />;
  }

  return <Workspace user={user} onLogout={handleLogout} />;
}

function Workspace({ user, onLogout }) {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [toasts, setToasts] = useState([]);

  // Shared user-controlled document selection state across Verification Results, Library, and AI Chat
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [acknowledgedRiskWarning, setAcknowledgedRiskWarning] = useState(false);
  const [preferredLanguage, setPreferredLanguage] = useState(
    user?.preferences?.preferredLanguage || 'auto'
  );

  const addToast = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const currentNav =
    appConfig.navItems.find((item) => item.path === location.pathname) ||
    appConfig.navItems[0];

  return (
    <div className="app-shell">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="main-area">
        <Navbar
          pageTitle={currentNav.label}
          user={user}
          onLogout={onLogout}
          onOpenMobileMenu={() => setMobileOpen(true)}
        />

        <main className="page-content">
          <Routes>
            <Route path="/" element={<Dashboard addToast={addToast} />} />
            <Route path="/upload" element={<DocumentUpload addToast={addToast} />} />
            <Route
              path="/verification"
              element={
                <VerificationResults
                  selectedDocIds={selectedDocIds}
                  setSelectedDocIds={setSelectedDocIds}
                  acknowledgedRiskWarning={acknowledgedRiskWarning}
                  setAcknowledgedRiskWarning={setAcknowledgedRiskWarning}
                  addToast={addToast}
                />
              }
            />
            <Route
              path="/chat"
              element={
                <Chat
                  selectedDocIds={selectedDocIds}
                  setSelectedDocIds={setSelectedDocIds}
                  acknowledgedRiskWarning={acknowledgedRiskWarning}
                  setAcknowledgedRiskWarning={setAcknowledgedRiskWarning}
                  defaultLanguage={preferredLanguage}
                  addToast={addToast}
                />
              }
            />
            <Route
              path="/library"
              element={
                <DocumentLibrary
                  setSelectedDocIds={setSelectedDocIds}
                  addToast={addToast}
                />
              }
            />
            <Route
              path="/evaluation"
              element={<EvaluationDashboard addToast={addToast} />}
            />
            <Route
              path="/settings"
              element={
                <Settings
                  user={user}
                  preferredLanguage={preferredLanguage}
                  setPreferredLanguage={setPreferredLanguage}
                  addToast={addToast}
                />
              }
            />
          </Routes>
        </main>
      </div>

      {toasts.length > 0 && (
        <div className="toast-container" aria-live="polite">
          {toasts.map((toast) => (
            <div key={toast.id} className={`toast ${toast.type}`}>
              <span>{toast.message}</span>
              <button
                type="button"
                className="btn-icon"
                onClick={() => dismissToast(toast.id)}
                style={{ padding: '2px', border: 'none' }}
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
