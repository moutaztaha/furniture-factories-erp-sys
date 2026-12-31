import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import { ConfirmModal } from './ConfirmModal';

const meta: Meta<typeof ConfirmModal> = {
  title: 'Components/ConfirmModal',
  component: ConfirmModal,
  parameters: { layout: 'centered' },
};

export default meta;
type Story = StoryObj<typeof ConfirmModal>;

export const Danger: Story = {
  args: {
    open: true,
    title: 'Delete Template',
    message: 'Are you sure you want to delete this BOM template? This action cannot be undone.',
    variant: 'danger',
    confirmLabel: 'Delete',
  },
};

export const Warning: Story = {
  args: {
    open: true,
    title: 'Stock Shortage',
    message: 'Some materials are not available in stock. Post anyway?',
    variant: 'warning',
    confirmLabel: 'Post Anyway',
  },
};

export const Info: Story = {
  args: {
    open: true,
    title: 'Regenerate BOM',
    message: 'This will recalculate all parts based on the current template. Continue?',
    variant: 'info',
    confirmLabel: 'Regenerate',
  },
};

export const Interactive = () => {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button onClick={() => setOpen(true)} style={{ padding: '8px 16px', cursor: 'pointer' }}>
        Open Modal
      </button>
      <ConfirmModal
        open={open}
        title="Confirm Action"
        message="This is an interactive demo. Click confirm or cancel."
        variant="warning"
        onConfirm={() => { alert('Confirmed!'); setOpen(false); }}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
};
