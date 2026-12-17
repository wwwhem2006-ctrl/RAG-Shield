import { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, FileText } from 'lucide-react';
import { ClassificationBadge } from './ClassificationBadge';

export function SourceCard({ source, onOpenPdfPage }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="source-card">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          marginBottom: '6px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontWeight: 600,
            color: 'var(--text-primary)',
            minWidth: 0,
          }}
        >
          <FileText size={14} style={{ color: 'var(--accent-cyan)', flexShrink: 0 }} />
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={source.documentName}
          >
            {source.documentName}
          </span>
        </div>

        <ClassificationBadge classification={source.verificationStatus || 'unverified'} />
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          color: 'var(--text-secondary)',
          marginBottom: '8px',
          fontSize: '11px',
        }}
      >
        <span>
          {source.pageNumber !== null && source.pageNumber !== undefined
            ? `Page ${source.pageNumber}`
            : 'Page N/A'}{' '}
          • Chunk #{source.chunkIndex}
        </span>

        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          {onOpenPdfPage && source.documentId && (
            <button
              type="button"
              className="btn btn-cyan btn-sm"
              style={{ padding: '2px 7px', fontSize: '11px' }}
              onClick={() => onOpenPdfPage(source)}
              title="Open original PDF page preview and supporting evidence"
            >
              <ExternalLink size={11} />
              Open Page
            </button>
          )}
          <button
            type="button"
            className="btn-icon"
            style={{ padding: '2px 5px' }}
            onClick={() => setExpanded((prev) => !prev)}
            aria-label={expanded ? 'Collapse passage' : 'Expand passage'}
          >
            {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        </div>
      </div>

      {(source.originalPassage || source.excerpt) && (
        <div
          style={{
            color: 'var(--text-secondary)',
            lineHeight: 1.48,
            ...(expanded
              ? { whiteSpace: 'pre-wrap', wordBreak: 'break-word' }
              : {
                  display: '-webkit-box',
                  WebkitLineClamp: 3,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }),
          }}
        >
          “{expanded ? source.originalPassage || source.excerpt : source.excerpt}”
        </div>
      )}
    </div>
  );
}
