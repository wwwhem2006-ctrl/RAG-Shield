import { useEffect, useState } from 'react';
import { Eraser, Globe, Shield, Sliders, UserCheck } from 'lucide-react';
import { appConfig } from '../config/appConfig';
import { api } from '../services/api';

export function Settings({
  user,
  preferredLanguage,
  setPreferredLanguage,
  addToast,
}) {
  const [allowExternal, setAllowExternal] = useState(
    Boolean(user?.preferences?.allowExternalSourceDiscovery)
  );
  const [includeUnverified, setIncludeUnverified] = useState(
    Boolean(user?.preferences?.includeUnverifiedByDefault)
  );
  const [includeSuspicious, setIncludeSuspicious] = useState(
    Boolean(user?.preferences?.includeSuspiciousByDefault)
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .getProfile()
      .then((res) => {
        if (res.user?.preferences) {
          setPreferredLanguage(res.user.preferences.preferredLanguage || 'auto');
          setAllowExternal(Boolean(res.user.preferences.allowExternalSourceDiscovery));
          setIncludeUnverified(Boolean(res.user.preferences.includeUnverifiedByDefault));
          setIncludeSuspicious(Boolean(res.user.preferences.includeSuspiciousByDefault));
        }
      })
      .catch(() => {});
  }, [setPreferredLanguage]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updatePreferences({
        preferredLanguage,
        allowExternalSourceDiscovery: allowExternal,
        includeUnverifiedByDefault: includeUnverified,
        includeSuspiciousByDefault: includeSuspicious,
      });
      addToast('Preferences saved.', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleClearConversations = async () => {
    try {
      await api.clearAllConversations();
      addToast('All conversation history cleared.', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div className="grid-2">
      <form className="card" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h3 className="card-title">
            <Globe size={17} style={{ color: 'var(--accent-cyan)' }} />
            Language &amp; Conversation Preferences
          </h3>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
            Default AI Chat Language
          </label>
          <select
            className="select"
            value={preferredLanguage}
            onChange={(e) => setPreferredLanguage(e.target.value)}
          >
            {appConfig.supportedLanguages.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px' }}>
            <input
              type="checkbox"
              checked={allowExternal}
              onChange={(e) => setAllowExternal(e.target.checked)}
            />
            Allow external official portal search by default (metadata title/publisher only)
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px' }}>
            <input
              type="checkbox"
              checked={includeUnverified}
              onChange={(e) => setIncludeUnverified(e.target.checked)}
            />
            Pre-select Unverified documents when opening chat (requires warning acknowledgement)
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px' }}>
            <input
              type="checkbox"
              checked={includeSuspicious}
              onChange={(e) => setIncludeSuspicious(e.target.checked)}
            />
            Pre-select Suspicious documents when opening chat (requires warning acknowledgement)
          </label>
        </div>

        <button type="submit" className="btn btn-lime" disabled={saving} style={{ alignSelf: 'flex-start' }}>
          <Sliders size={15} />
          {saving ? 'Saving...' : 'Save Preferences'}
        </button>
      </form>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h3 className="card-title">
            <Shield size={17} style={{ color: 'var(--accent-lime)' }} />
            Privacy &amp; Account Controls
          </h3>
        </div>

        <div style={{ padding: '12px', borderRadius: '10px', background: '#07131f', border: '1px solid var(--border-subtle)', fontSize: '13px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, marginBottom: '4px' }}>
            <UserCheck size={15} style={{ color: 'var(--accent-cyan)' }} />
            Signed-In Workspace Profile
          </div>
          <div style={{ color: 'var(--text-secondary)' }}>
            {user?.name || 'Workspace User'} ({user?.email || 'Protected session'})
          </div>
        </div>

        <div style={{ padding: '12px', borderRadius: '10px', background: '#07131f', border: '1px solid var(--border-subtle)', fontSize: '13px', color: 'var(--text-secondary)' }}>
          Uploaded document content is strictly isolated per user account and is never transmitted to external web search services without your explicit consent.
        </div>

        <button
          type="button"
          className="btn btn-danger"
          onClick={handleClearConversations}
          style={{ alignSelf: 'flex-start' }}
        >
          <Eraser size={15} />
          Clear All Conversation History
        </button>
      </div>
    </div>
  );
}
