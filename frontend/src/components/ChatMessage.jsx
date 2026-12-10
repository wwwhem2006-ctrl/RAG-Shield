import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bot,
  Check,
  CheckCircle2,
  Copy,
  ShieldAlert,
  User,
  XCircle,
} from 'lucide-react';
import { SourceCard } from './SourceCard';

const MODE_LABELS = {
  general: 'General AI',
  rag: 'RAG Mode',
  agent: 'AI Agent',
};

export function ChatMessage({
  message,
  onResolveApproval,
  approvingId,
}) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  const pending = message.pendingApproval;
  const isAwaiting = pending && pending.status === 'pending';

  return (
    <div className={`chat-bubble-row ${isUser ? 'user' : 'assistant'}`}>
      <div className={`chat-avatar ${isUser ? 'user' : 'assistant'}`}>
        {isUser ? <User size={16} /> : <Bot size={16} />}
      </div>

      <div className={`chat-bubble ${isUser ? 'user' : 'assistant'}`}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            marginBottom: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontWeight: 600, fontSize: '12px' }}>
              {isUser ? 'You' : 'Nexorix AI'}
            </span>
            {message.mode && (
              <span className="badge badge-neutral" style={{ fontSize: '11px' }}>
                {MODE_LABELS[message.mode] || message.mode}
              </span>
            )}
          </div>

          {!isUser && (
            <button
              type="button"
              className="btn-icon"
              onClick={handleCopy}
              title="Copy response"
              aria-label="Copy response"
              style={{ padding: '4px 6px' }}
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
            </button>
          )}
        </div>

        <div className="markdown-body">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>
            {message.content || ''}
          </ReactMarkdown>
        </div>

        {isAwaiting && onResolveApproval && (
          <div
            style={{
              marginTop: '12px',
              padding: '12px',
              borderRadius: '10px',
              backgroundColor: 'var(--status-warning-soft)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontWeight: 600,
                color: 'var(--status-warning)',
                marginBottom: '8px',
              }}
            >
              <ShieldAlert size={16} />
              <span>Action Approval Required ({pending.toolName})</span>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-success btn-sm"
                disabled={approvingId === pending.approvalId}
                onClick={() => onResolveApproval(pending, true)}
              >
                <CheckCircle2 size={14} />
                {approvingId === pending.approvalId
                  ? 'Executing...'
                  : 'Approve & Execute'}
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={approvingId === pending.approvalId}
                onClick={() => onResolveApproval(pending, false)}
              >
                <XCircle size={14} />
                Decline
              </button>
            </div>
          </div>
        )}

        {Array.isArray(message.sources) && message.sources.length > 0 && (
          <div style={{ marginTop: '12px' }}>
            <div
              style={{
                fontSize: '12px',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                marginBottom: '6px',
              }}
            >
              Sources ({message.sources.length})
            </div>
            <div className="sources-grid">
              {message.sources.map((source, index) => (
                <SourceCard
                  key={`${source.documentId || source.documentName}-${source.chunkIndex}-${index}`}
                  source={source}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
