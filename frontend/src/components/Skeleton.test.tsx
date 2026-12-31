import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Skeleton, SkeletonTable, SkeletonCard, SkeletonList } from './Skeleton';

describe('Skeleton', () => {
  it('renders with default dimensions', () => {
    const { container } = render(<Skeleton />);
    const el = container.firstChild as HTMLElement;
    expect(el).toBeInTheDocument();
    expect(el.style.width).toBe('100%');
    expect(el.style.height).toBe('16px');
    expect(el.style.borderRadius).toBe('6px');
  });

  it('renders with custom dimensions', () => {
    const { container } = render(<Skeleton width="200px" height="24px" borderRadius="12px" />);
    const el = container.firstChild as HTMLElement;
    expect(el.style.width).toBe('200px');
    expect(el.style.height).toBe('24px');
    expect(el.style.borderRadius).toBe('12px');
  });

  it('applies custom style', () => {
    const { container } = render(<Skeleton style={{ marginBottom: '10px' }} />);
    const el = container.firstChild as HTMLElement;
    expect(el.style.marginBottom).toBe('10px');
  });

  it('has shimmer animation class', () => {
    const { container } = render(<Skeleton />);
    const el = container.firstChild as HTMLElement;
    expect(el.className).toContain('skeleton-pulse');
  });
});

describe('SkeletonTable', () => {
  it('renders correct number of rows and columns', () => {
    const { container } = render(<SkeletonTable rows={3} cols={4} />);
    // 1 header row + 3 data rows = 4 flex rows
    const rows = container.querySelectorAll('[style*="display: flex"]');
    expect(rows.length).toBe(4); // 1 header + 3 rows
  });

  it('uses default 5 rows and 4 cols', () => {
    const { container } = render(<SkeletonTable />);
    const rows = container.querySelectorAll('[style*="display: flex"]');
    expect(rows.length).toBe(6); // 1 header + 5 rows
  });
});

describe('SkeletonCard', () => {
  it('renders a card with skeleton elements', () => {
    const { container } = render(<SkeletonCard />);
    const skeletons = container.querySelectorAll('.skeleton-pulse');
    expect(skeletons.length).toBeGreaterThanOrEqual(3);
  });

  it('has pc-card class', () => {
    const { container } = render(<SkeletonCard />);
    expect(container.firstChild).toHaveClass('pc-card');
  });
});

describe('SkeletonList', () => {
  it('renders correct number of list items', () => {
    const { container } = render(<SkeletonList count={4} />);
    const items = container.querySelectorAll('[style*="border-bottom"]');
    expect(items.length).toBe(4);
  });

  it('uses default count of 6', () => {
    const { container } = render(<SkeletonList />);
    const items = container.querySelectorAll('[style*="border-bottom"]');
    expect(items.length).toBe(6);
  });

  it('has pc-list class on container', () => {
    const { container } = render(<SkeletonList />);
    expect(container.firstChild).toHaveClass('pc-list');
  });
});
