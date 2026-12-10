import { FileText } from 'lucide-react';

export function SourceCard({ source }) {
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
          <FileText size={14} style={{ color: 'var(--accent-blue)', flexShrink: 0 }} />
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

        {typeof source.score === 'number' && (
          <span className="badge badge-blue">
            {(source.score * 100).toFixed(0)}%
          </span>
        )}
      </div>

      <div
        style={{
          display: 'flex',
          gap: '8px',
          color: 'var(--text-muted)',
          marginBottom: '6px',
          fontSize: '11px',
        }}
      >
        <span>Chunk #{source.chunkIndex}</span>
        {source.pageNumber !== null && source.pageNumber !== undefined && (
          <span>• Page {source.pageNumber}</span>
        )}
      </div>

      {source.excerpt && (
        <div
          style={{
            color: 'var(--text-secondary)',
            lineHeight: 1.45,
            display: '-webkit-box',
            WebkitLineClamp: 3,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {source.excerpt}
        </div>
      )}
    </div>
  );
}
