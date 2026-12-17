import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Eraser,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { appConfig } from '../config/appConfig';
import { api } from '../services/api';
import { ChatMessage } from '../components/ChatMessage';
import { ClassificationBadge } from '../components/ClassificationBadge';

export function Chat({
  selectedDocIds,
  setSelectedDocIds,
  acknowledgedRiskWarning,
  setAcknowledgedRiskWarning,
  defaultLanguage = 'auto',
  addToast,
}) {
  const [documents, setDocuments] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [activeConversation, setActiveConversation] = useState(null);
  const [mode, setMode] = useState('rag');
  const [language, setLanguage] = useState(defaultLanguage || 'auto');
  const [agents, setAgents] = useState([]);
  const [selectedAgentId, setSelectedAgentId] = useState('research-agent');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingInit, setLoadingInit] = useState(true);
  const [approvingId, setApprovingId] = useState(null);
  const [error, setError] = useState(null);
  const [sidebarTab, setSidebarTab] = useState('documents');

  // PDF Page Preview & Supporting Evidence modal state
  const [previewModal, setPreviewModal] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const messagesEndRef = useRef(null);
  const abortControllerRef = useRef(null);

  const loadInitialData = useCallback(async () => {
    setLoadingInit(true);
    try {
      const [docsRes, convsRes, agentsRes] = await Promise.all([
        api.listDocuments(),
        api.listConversations(),
        api.listAgents().catch(() => ({ agents: [] })),
      ]);
      const docs = docsRes.documents || [];
      setDocuments(docs);
      setConversations(convsRes.conversations || []);
      if (agentsRes.agents?.length) setAgents(agentsRes.agents);

      // Default to Verified documents if nothing was explicitly selected yet
      if (selectedDocIds.length === 0 && docs.length > 0) {
        const verifiedIds = docs.filter((d) => d.classification === 'verified').map((d) => d._id);
        if (verifiedIds.length > 0) {
          setSelectedDocIds(verifiedIds);
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingInit(false);
    }
  }, [selectedDocIds.length, setSelectedDocIds]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages?.length, sending]);

  useEffect(() => {
    return () => {
      if (previewModal?.blobUrl) {
        URL.revokeObjectURL(previewModal.blobUrl);
      }
    };
  }, [previewModal]);

  const toggleDocSelection = (id) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedDocs = documents.filter((d) => selectedDocIds.includes(d._id));
  const hasUntrustedSelected = selectedDocs.some(
    (d) => d.classification === 'unverified' || d.classification === 'suspicious'
  );

  const handleNewChat = () => {
    setActiveConversation(null);
    setError(null);
  };

  const handleSelectConversation = (conv) => {
    setActiveConversation(conv);
    if (conv.mode) setMode(conv.mode);
    if (conv.language) setLanguage(conv.language);
    if (conv.agentId) setSelectedAgentId(conv.agentId);
    if (Array.isArray(conv.selectedDocumentIds) && conv.selectedDocumentIds.length > 0) {
      setSelectedDocIds(conv.selectedDocumentIds);
    }
    if (conv.acknowledgedRiskWarning) {
      setAcknowledgedRiskWarning(true);
    }
    setError(null);
  };

  const handleDeleteConversation = async (e, id) => {
    e.stopPropagation();
    try {
      await api.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c._id !== id));
      if (activeConversation?._id === id) setActiveConversation(null);
      addToast('Conversation deleted.', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleClearHistory = async () => {
    try {
      await api.clearAllConversations();
      setConversations([]);
      setActiveConversation(null);
      addToast('Cleared chat history.', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setSending(false);
    }
  };

  const handleSend = async (promptOverride = null, { regenerate = false } = {}) => {
    const text = (promptOverride ?? input).trim();
    if ((!text && !regenerate) || sending) return;

    if (mode !== 'general') {
      if (selectedDocs.length === 0) {
        addToast('Select at least one document in the left panel before querying.', 'error');
        return;
      }
      if (hasUntrustedSelected && !acknowledgedRiskWarning) {
        addToast('Please acknowledge the risk warning for unverified or suspicious documents.', 'error');
        return;
      }
    }

    setError(null);
    setSending(true);
    if (!promptOverride && !regenerate) setInput('');

    const optimisticUserMsg = regenerate
      ? null
      : {
          _id: `temp-${Date.now()}`,
          role: 'user',
          content: text,
          mode,
        };

    if (optimisticUserMsg) {
      setActiveConversation((prev) =>
        prev
          ? { ...prev, messages: [...prev.messages, optimisticUserMsg] }
          : {
              _id: null,
              title: text.slice(0, 48),
              mode,
              messages: [optimisticUserMsg],
            }
      );
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const res = await api.sendChatMessage(
        {
          message: text,
          mode,
          language,
          conversationId: activeConversation?._id || null,
          selectedDocumentIds: selectedDocs.map((d) => d._id),
          acknowledgedRiskWarning,
          regenerate,
          agentId: mode === 'agent' ? selectedAgentId : undefined,
        },
        controller.signal
      );

      setActiveConversation(res.conversation);
      setConversations((prev) => {
        const filtered = prev.filter((c) => c._id !== res.conversation._id);
        return [res.conversation, ...filtered];
      });
    } catch (err) {
      setError(err.message);
      if (!err.cancelled) addToast(err.message, 'error');
      if (optimisticUserMsg) {
        setActiveConversation((prev) =>
          prev
            ? {
                ...prev,
                messages: prev.messages.filter((m) => m._id !== optimisticUserMsg._id),
              }
            : null
        );
        if (!promptOverride) setInput(text);
      }
    } finally {
      abortControllerRef.current = null;
      setSending(false);
    }
  };

  const handleOpenPdfPage = async (source) => {
    setLoadingPreview(true);
    try {
      const [docRes, evidenceRes] = await Promise.all([
        api.getDocument(source.documentId),
        api.getDocumentEvidence(source.documentId).catch(() => null),
      ]);

      let blobUrl = null;
      if (docRes.document?.fileType === 'pdf') {
        blobUrl = await api.fetchDocumentPdfBlobUrl(source.documentId).catch(() => null);
      }

      const pageObj = (docRes.document?.pages || []).find(
        (p) => p.pageNumber === source.pageNumber
      );

      setPreviewModal({
        source,
        document: docRes.document,
        report: evidenceRes?.report || docRes.report,
        blobUrl,
        pageText: pageObj?.text || source.originalPassage || source.excerpt,
      });
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleResolveApproval = async (pending, approved) => {
    setApprovingId(pending.approvalId);
    setError(null);
    try {
      await api.approveAgentAction({
        executionLogId: pending.executionLogId,
        approvalId: pending.approvalId,
        approved,
      });
      const res = await api.listConversations();
      const list = res.conversations || [];
      setConversations(list);
      if (activeConversation?._id) {
        const updated = list.find((c) => c._id === activeConversation._id);
        if (updated) setActiveConversation(updated);
      }
      addToast(
        approved ? 'Action approved and executed.' : 'Action declined.',
        approved ? 'success' : 'info'
      );
    } catch (err) {
      setError(err.message);
      addToast(err.message, 'error');
    } finally {
      setApprovingId(null);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const quickPrompts = appConfig.quickPrompts[mode] || [];
  const messages = activeConversation?.messages || [];
  const lastAssistantIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant') return i;
    }
    return -1;
  })();

  return (
    <div className="chat-layout">
      {/* Left Sidebar: Selected Documents & Conversation History */}
      <div className="chat-sidebar-panel">
        <div
          style={{
            padding: '10px',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            gap: '6px',
          }}
        >
          <button
            type="button"
            className={`mode-tab ${sidebarTab === 'documents' ? 'active' : ''}`}
            style={{ flex: 1, fontSize: '12px' }}
            onClick={() => setSidebarTab('documents')}
          >
            Docs ({selectedDocs.length}/{documents.length})
          </button>
          <button
            type="button"
            className={`mode-tab ${sidebarTab === 'history' ? 'active' : ''}`}
            style={{ flex: 1, fontSize: '12px' }}
            onClick={() => setSidebarTab('history')}
          >
            History ({conversations.length})
          </button>
        </div>

        {sidebarTab === 'documents' ? (
          <div style={{ flex: 1, overflowY: 'auto', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--accent-cyan)' }}>
                Selected Scope
              </span>
              <Link to="/verification" style={{ fontSize: '11px', color: 'var(--accent-cyan)', textDecoration: 'underline' }}>
                Manage Selection
              </Link>
            </div>

            {loadingInit ? (
              <div className="empty-state" style={{ padding: '20px' }}>
                <Loader2 size={18} className="spin" />
              </div>
            ) : documents.length === 0 ? (
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)', padding: '12px 4px' }}>
                No uploaded documents yet. <Link to="/upload" style={{ color: 'var(--accent-cyan)', textDecoration: 'underline' }}>Upload PDFs</Link> first.
              </div>
            ) : (
              documents.map((doc) => {
                const checked = selectedDocIds.includes(doc._id);
                return (
                  <label
                    key={doc._id}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                      padding: '9px 10px',
                      borderRadius: '10px',
                      backgroundColor: checked ? 'rgba(0, 123, 255, 0.14)' : '#07131f',
                      border: `1px solid ${checked ? 'rgba(0, 212, 255, 0.4)' : 'var(--border-subtle)'}`,
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDocSelection(doc._id)}
                      />
                      <span
                        style={{
                          fontSize: '12px',
                          fontWeight: 600,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={doc.originalName}
                      >
                        {doc.originalName}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <ClassificationBadge classification={doc.classification} />
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {doc.pageCount ?? '—'}p
                      </span>
                    </div>
                  </label>
                );
              })
            )}

            {hasUntrustedSelected && (
              <div className="alert alert-warning" style={{ padding: '10px', marginBottom: 0, fontSize: '11px' }}>
                <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                <div>
                  <div>Unverified or suspicious documents included.</div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px', fontWeight: 600, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={acknowledgedRiskWarning}
                      onChange={(e) => setAcknowledgedRiskWarning(e.target.checked)}
                    />
                    Acknowledge risk
                  </label>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ padding: '10px', display: 'flex', gap: '6px', borderBottom: '1px solid var(--border-subtle)' }}>
              <button type="button" className="btn btn-lime btn-sm" style={{ flex: 1 }} onClick={handleNewChat}>
                <MessageSquarePlus size={13} />
                New Chat
              </button>
              {conversations.length > 0 && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={handleClearHistory}
                  title="Clear all chat history"
                >
                  <Eraser size={13} />
                </button>
              )}
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {conversations.length === 0 ? (
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', padding: '16px' }}>
                  No saved conversations yet.
                </div>
              ) : (
                conversations.map((conv) => (
                  <div
                    key={conv._id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectConversation(conv)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSelectConversation(conv);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      padding: '9px 10px',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      backgroundColor: activeConversation?._id === conv._id ? 'rgba(0, 123, 255, 0.18)' : '#07131f',
                      border: `1px solid ${
                        activeConversation?._id === conv._id ? 'rgba(0, 212, 255, 0.4)' : 'var(--border-subtle)'
                      }`,
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: '12px',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {conv.title}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {conv.mode?.toUpperCase()} • {conv.messages?.length || 0} msgs
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={(e) => handleDeleteConversation(e, conv._id)}
                      style={{ padding: '4px', border: 'none' }}
                      aria-label="Delete conversation"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Main Chat Panel */}
      <div className="chat-main-panel">
        <div className="chat-toolbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div className="mode-tabs" role="tablist" aria-label="Chat mode">
              {appConfig.chatModes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={mode === item.id}
                  className={`mode-tab ${mode === item.id ? 'active' : ''}`}
                  onClick={() => setMode(item.id)}
                  title={item.description}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {mode === 'agent' && (
              <select
                className="select"
                style={{ width: 'auto', padding: '6px 10px', fontSize: '12px' }}
                value={selectedAgentId}
                onChange={(e) => setSelectedAgentId(e.target.value)}
              >
                {(agents.length > 0
                  ? agents
                  : [
                      { agentId: 'research-agent', name: 'Research Agent' },
                      { agentId: 'document-analysis-agent', name: 'Document Analysis Agent' },
                      { agentId: 'task-management-agent', name: 'Task Management Agent' },
                    ]
                ).map((a) => (
                  <option key={a.agentId} value={a.agentId}>
                    {a.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Globe size={15} style={{ color: 'var(--accent-cyan)' }} />
            <select
              className="select"
              style={{ width: 'auto', padding: '6px 10px', fontSize: '12px' }}
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              aria-label="Response language"
            >
              {appConfig.supportedLanguages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>

            <button type="button" className="btn btn-secondary btn-sm" onClick={handleNewChat}>
              <MessageSquarePlus size={14} />
              New Chat
            </button>
          </div>
        </div>

        <div className="chat-messages">
          {error && (
            <div className="alert alert-danger" style={{ marginBottom: 0 }}>
              <AlertCircle size={17} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {messages.length === 0 ? (
            <div className="empty-state" style={{ margin: 'auto' }}>
              <Sparkles size={32} style={{ color: 'var(--accent-cyan)' }} />
              <div style={{ fontWeight: 700, fontSize: '17px', color: 'var(--text-primary)' }}>
                RAG Shield Evidence-Grounded AI Chat
              </div>
              <div style={{ maxWidth: '500px', fontSize: '13px' }}>
                Retrieving strictly from <strong>{selectedDocs.length}</strong> selected document(s). Ask questions in English, Tamil, Hindi, Telugu, Malayalam, or Kannada.
              </div>

              {quickPrompts.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center', marginTop: '10px' }}>
                  {quickPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      className="btn btn-cyan btn-sm"
                      onClick={() => handleSend(prompt)}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            messages.map((msg, idx) => (
              <ChatMessage
                key={msg._id || idx}
                message={msg}
                isLastAssistant={idx === lastAssistantIdx}
                onRegenerate={() => handleSend(null, { regenerate: true })}
                onOpenPdfPage={handleOpenPdfPage}
                onResolveApproval={handleResolveApproval}
                approvingId={approvingId}
                disabled={sending}
              />
            ))
          )}

          {sending && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--accent-cyan)', padding: '8px 4px' }}>
              <Loader2 size={16} className="spin" />
              <span>Retrieving verified passages &amp; validating citations...</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        <div className="chat-composer">
          <textarea
            className="textarea"
            rows={2}
            style={{ minHeight: '46px', maxHeight: '140px' }}
            placeholder="Ask a question across your selected documents in English, Tamil, Hindi, Telugu, Malayalam, or Kannada..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={sending}
          />
          {sending ? (
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleStopGeneration}
              style={{ height: '46px' }}
            >
              <Square size={15} />
              Stop
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-lime"
              onClick={() => handleSend()}
              disabled={!input.trim()}
              style={{ height: '46px' }}
            >
              <Send size={16} />
              Send
            </button>
          )}
        </div>
      </div>

      {/* Original PDF Page Preview & Supporting Evidence Modal */}
      {(previewModal || loadingPreview) && (
        <div
          className="modal-backdrop"
          onClick={() => setPreviewModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '1020px' }}>
            <div className="modal-header">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <FileText size={17} style={{ color: 'var(--accent-cyan)' }} />
                  <h3 style={{ margin: 0, fontSize: '16px' }}>
                    {previewModal?.source?.documentName || 'Loading preview...'}
                  </h3>
                  {previewModal?.source && (
                    <ClassificationBadge
                      classification={previewModal.source.verificationStatus}
                    />
                  )}
                </div>
                {previewModal?.source && (
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '3px' }}>
                    Page {previewModal.source.pageNumber ?? 'N/A'} • Chunk #{previewModal.source.chunkIndex}
                  </div>
                )}
              </div>
              <button type="button" className="btn-icon" onClick={() => setPreviewModal(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="modal-body">
              {loadingPreview ? (
                <div className="empty-state">
                  <Loader2 size={24} className="spin" />
                  <span>Loading PDF page and verification proof...</span>
                </div>
              ) : (
                <div className="grid-2" style={{ gap: '14px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ fontWeight: 600, fontSize: '13px', color: 'var(--accent-cyan)' }}>
                      Cited Passage &amp; Page {previewModal.source.pageNumber ?? 'N/A'} Text
                    </div>
                    <div
                      style={{
                        padding: '12px',
                        borderRadius: '10px',
                        background: '#07131f',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '12.5px',
                        lineHeight: 1.6,
                        maxHeight: '360px',
                        overflowY: 'auto',
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {previewModal.pageText || 'No text available for this page.'}
                    </div>

                    {previewModal.report && (
                      <div
                        style={{
                          padding: '12px',
                          borderRadius: '10px',
                          background: '#07131f',
                          border: '1px solid var(--border-subtle)',
                          fontSize: '12px',
                        }}
                      >
                        <div style={{ fontWeight: 600, marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <ShieldCheck size={14} style={{ color: 'var(--accent-cyan)' }} />
                          Verification Evidence Summary
                        </div>
                        <div style={{ color: 'var(--text-secondary)' }}>
                          {previewModal.report.detailedReason}
                        </div>
                        {previewModal.report.sourceVerification?.officialSourceUrl && (
                          <div style={{ marginTop: '6px' }}>
                            <a
                              href={previewModal.report.sourceVerification.officialSourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              style={{ color: 'var(--accent-cyan)', textDecoration: 'underline' }}
                            >
                              Official Source <ExternalLink size={11} style={{ display: 'inline' }} />
                            </a>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <div style={{ fontWeight: 600, fontSize: '13px', color: 'var(--accent-cyan)', marginBottom: '8px' }}>
                      Original PDF Page Preview
                    </div>
                    {previewModal.blobUrl ? (
                      <iframe
                        title="Original PDF Page Preview"
                        src={`${previewModal.blobUrl}#page=${previewModal.source.pageNumber || 1}`}
                        style={{
                          width: '100%',
                          height: '440px',
                          border: '1px solid var(--border-strong)',
                          borderRadius: '10px',
                          background: '#050b12',
                        }}
                      />
                    ) : (
                      <div className="empty-state" style={{ border: '1px solid var(--border-subtle)', borderRadius: '10px', height: '360px' }}>
                        <FileText size={26} />
                        <span>Embedded PDF viewer unavailable for this document format; inspect extracted page text on the left.</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
