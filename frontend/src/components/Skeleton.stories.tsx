import type { Meta, StoryObj } from '@storybook/react';
import { Skeleton, SkeletonTable, SkeletonCard, SkeletonList } from './Skeleton';
import './Skeleton.css';

const meta: Meta<typeof Skeleton> = {
  title: 'Components/Skeleton',
  component: Skeleton,
  parameters: { layout: 'padded' },
};

export default meta;
type Story = StoryObj<typeof Skeleton>;

export const Default: Story = {
  args: {
    width: '100%',
    height: '16px',
  },
};

export const LargeBlock: Story = {
  args: {
    width: '300px',
    height: '200px',
    borderRadius: '12px',
  },
};

export const Table = () => (
  <div style={{ maxWidth: '600px' }}>
    <SkeletonTable rows={5} cols={4} />
  </div>
);

export const Card = () => (
  <div style={{ maxWidth: '400px' }}>
    <SkeletonCard />
  </div>
);

export const List = () => (
  <div style={{ maxWidth: '300px', border: '1px solid #333', borderRadius: '8px' }}>
    <SkeletonList count={5} />
  </div>
);

export const MultipleVariants = () => (
  <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
    <div style={{ width: '200px' }}>
      <h4 style={{ color: '#fff', marginBottom: '8px' }}>Text Lines</h4>
      <Skeleton width="100%" height="14px" style={{ marginBottom: '8px' }} />
      <Skeleton width="80%" height="14px" style={{ marginBottom: '8px' }} />
      <Skeleton width="60%" height="14px" />
    </div>
    <div style={{ width: '200px' }}>
      <h4 style={{ color: '#fff', marginBottom: '8px' }}>Avatar + Text</h4>
      <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
        <Skeleton width="40px" height="40px" borderRadius="50%" />
        <div style={{ flex: 1 }}>
          <Skeleton width="100%" height="14px" style={{ marginBottom: '6px' }} />
          <Skeleton width="60%" height="12px" />
        </div>
      </div>
    </div>
  </div>
);
