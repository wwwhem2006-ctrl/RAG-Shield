import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { appConfig } from '../config/appConfig';
import { api } from '../services/api';
import { ChatMessage } from '../components/ChatMessage';

export function Chat({ addToast }) {
  const [conversations, setConversations] = useState([]);
  const [activeConversation, setActiveConversation] = useState(null);
  const [mode, setMode] = useState('rag');
  const [agents, setAgents] = useState([]);
  const [selectedAgentId, setSelectedAgentId] = useState('research-agent');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [approvingId, setApprovingId] = useState(null);
  const [error, setError] = useState(null);

  const messagesEndRef = useRef(null);

  const fetchConversations = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await api.listConversations();
      setConversations(res.conversations || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    fetchConversations();
    api
      .listAgents()
      .then((res) => {
        if (res.agents?.length) {
          setAgents(res.agents);
        }
      })
      .catch(() => {});
  }, [fetchConversations]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages?.length, sending]);

  const handleNewChat = () => {
    setActiveConversation(null);
    setError(null);
  };

  const handleSelectConversation = (conv) => {
    setActiveConversation(conv);
    if (conv.mode) setMode(conv.mode);
    if (conv.agentId) setSelectedAgentId(conv.agentId);
    setError(null);
  };

  const handleDeleteConversation = async (e, id) => {
    e.stopPropagation();
    try {
      await api.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c._id !== id));
      if (activeConversation?._id === id) {
        setActiveConversation(null);
      }
      addToast('Conversation deleted.', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleSend = async (promptOverride = null) => {
    const text = (promptOverride ?? input).trim();
    if (!text || sending) return;

    setError(null);
    setSending(true);
    if (!promptOverride) setInput('');

    // Optimistic preview message
    const optimisticUserMsg = {
      _id: `temp-${Date.now()}`,
      role: 'user',
      content: text,
      mode,
    };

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

    try {
      const res = await api.sendChatMessage({
        message: text,
        mode,
        conversationId: activeConversation?._id || null,
        agentId: mode === 'agent' ? selectedAgentId : undefined,
      });

      setActiveConversation(res.conversation);
      setConversations((prev) => {
        const filtered = prev.filter((c) => c._id !== res.conversation._id);
        return [res.conversation, ...filtered];
      });
    } catch (err) {
      setError(err.message);
      addToast(err.message, 'error');
      // Revert optimistic message on error
      setActiveConversation((prev) =>
        prev
          ? {
              ...prev,
              messages: prev.messages.filter(
                (m) => m._id !== optimisticUserMsg._id
              ),
            }
          : null
      );
      if (!promptOverride) setInput(text);
    } finally {
      setSending(false);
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
      // Reload conversations so the synced resolution message appears
      const res = await api.listConversations();
      const list = res.conversations || [];
      setConversations(list);
      if (activeConversation?._id) {
        const updated = list.find((c) => c._id === activeConversation._id);
        if (updated) setActiveConversation(updated);
      }
      addToast(
        approved ? 'Tool action approved and executed.' : 'Tool action declined.',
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

  return (
    <div className="chat-layout">
      {/* Left History Panel */}
      <div className="chat-history-panel">
        <div
          style={{
            padding: '12px',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <span style={{ fontWeight: 600 }}>Conversations</span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleNewChat}
          >
            <MessageSquarePlus size={14} />
            New
          </button>
        </div>

        <div className="chat-history-list">
          {loadingHistory ? (
            <div className="empty-state" style={{ padding: '20px' }}>
              <Loader2 size={18} className="spin" />
            </div>
          ) : conversations.length === 0 ? (
            <div
              style={{
                padding: '18px 10px',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: '12px',
              }}
            >
              No saved conversations yet.
            </div>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv._id}
                role="button"
                tabIndex={0}
                className={`conversation-item ${
                  activeConversation?._id === conv._id ? 'active' : ''
                }`}
                onClick={() => handleSelectConversation(conv)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSelectConversation(conv);
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontWeight: 500,
                      fontSize: '13px',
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
                  title="Delete conversation"
                  aria-label="Delete conversation"
                  style={{ border: 'none', padding: '4px' }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Main Chat Panel */}
      <div className="chat-main-panel">
        <div className="chat-toolbar">
          <div className="mode-tabs" role="tablist" aria-label="Assistant mode">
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                Agent:
              </span>
              <select
                className="select"
                style={{ width: 'auto', padding: '6px 10px' }}
                value={selectedAgentId}
                onChange={(e) => setSelectedAgentId(e.target.value)}
              >
                {(agents.length > 0
                  ? agents
                  : [
                      { agentId: 'research-agent', name: 'Research Agent' },
                      {
                        agentId: 'document-analysis-agent',
                        name: 'Document Analysis Agent',
                      },
                      {
                        agentId: 'task-management-agent',
                        name: 'Task Management Agent',
                      },
                    ]
                ).map((agent) => (
                  <option key={agent.agentId} value={agent.agentId}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </div>
          )}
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
              <Sparkles size={30} style={{ color: 'var(--accent-blue)' }} />
              <div style={{ fontWeight: 600, fontSize: '16px', color: 'var(--text-primary)' }}>
                {appConfig.chatModes.find((m) => m.id === mode)?.label}
              </div>
              <div style={{ maxWidth: '460px' }}>
                {appConfig.chatModes.find((m) => m.id === mode)?.description}
              </div>

              {quickPrompts.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '8px',
                    justifyContent: 'center',
                    marginTop: '10px',
                  }}
                >
                  {quickPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      className="btn btn-secondary btn-sm"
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
                onResolveApproval={handleResolveApproval}
                approvingId={approvingId}
              />
            ))
          )}

          {sending && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                color: 'var(--text-secondary)',
                padding: '8px 4px',
              }}
            >
              <Loader2 size={16} className="spin" />
              <span>
                {mode === 'rag'
                  ? 'Retrieving semantic context and synthesizing cited answer...'
                  : mode === 'agent'
                    ? 'Running Gemini function-calling agent...'
                    : 'Generating Gemini response...'}
              </span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        <div className="chat-composer">
          <textarea
            className="textarea"
            rows={2}
            style={{ minHeight: '46px', maxHeight: '140px' }}
            placeholder={`Ask in ${
              appConfig.chatModes.find((m) => m.id === mode)?.label
            }... (Enter to send, Shift+Enter for new line)`}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={sending}
          />
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => handleSend()}
            disabled={!input.trim() || sending}
            style={{ height: '46px' }}
          >
            {sending ? (
              <Loader2 size={16} className="spin" />
            ) : (
              <Send size={16} />
            )}
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
