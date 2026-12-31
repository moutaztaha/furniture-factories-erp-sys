/**
 * Loading skeleton components to replace "Loading..." text.
 * Enhancement 16: Styled loading skeletons.
 */

interface SkeletonProps {
  width?: string;
  height?: string;
  borderRadius?: string;
  style?: React.CSSProperties;
}

export function Skeleton({ width = '100%', height = '16px', borderRadius = '6px', style }: SkeletonProps) {
  return (
    <div
      className="skeleton-pulse"
      style={{
        width, height, borderRadius,
        background: 'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%)',
        backgroundSize: '200% 100%',
        animation: 'skeleton-shimmer 1.5s ease-in-out infinite',
        ...style,
      }}
    />
  );
}

export function SkeletonTable({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div style={{ padding: '12px' }}>
      {/* Header */}
      <div style={{ display: 'flex', gap: '12px', marginBottom: '16px' }}>
        {Array.from({ length: cols }).map((_, i) => (
          <Skeleton key={i} width={`${100 / cols}%`} height="14px" />
        ))}
      </div>
      {/* Rows */}
      {Array.from({ length: rows }).map((_, ri) => (
        <div key={ri} style={{ display: 'flex', gap: '12px', marginBottom: '12px' }}>
          {Array.from({ length: cols }).map((_, ci) => (
            <Skeleton key={ci} width={`${100 / cols}%`} height="18px" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function SkeletonCard() {
  return (
    <div className="pc-card" style={{ padding: '20px' }}>
      <Skeleton width="40%" height="20px" style={{ marginBottom: '16px' }} />
      <Skeleton width="100%" height="14px" style={{ marginBottom: '10px' }} />
      <Skeleton width="80%" height="14px" style={{ marginBottom: '10px' }} />
      <Skeleton width="60%" height="14px" />
    </div>
  );
}

export function SkeletonList({ count = 6 }: { count?: number }) {
  return (
    <div className="pc-list">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} style={{ padding: '12px 14px', borderBottom: '1px solid var(--border-color)' }}>
          <Skeleton width="60%" height="16px" style={{ marginBottom: '8px' }} />
          <Skeleton width="40%" height="12px" />
        </div>
      ))}
    </div>
  );
}
