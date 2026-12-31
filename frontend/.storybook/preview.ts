import type { Preview } from '@storybook/react';
import '../src/styles/index.css';

const preview: Preview = {
  parameters: {
    backgrounds: {
      default: 'dark',
      values: [
        { name: 'dark', value: '#0a0e1a' },
        { name: 'light', value: '#ffffff' },
      ],
    },
  },
};

export default preview;
