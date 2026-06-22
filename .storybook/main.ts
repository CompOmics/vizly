import type { StorybookConfig } from '@storybook/vue3-vite'
import { resolve } from 'path'

const config: StorybookConfig = {
  stories: [
    '../src/**/*.mdx',
    '../src/**/*.stories.@(js|jsx|mjs|ts|tsx)'
  ],
  addons: [
    '@storybook/addon-essentials',
    '@storybook/addon-interactions'
  ],
  framework: {
    name: '@storybook/vue3-vite',
    options: {}
  },
  viteFinal(config) {
    config.base = process.env.STORYBOOK_BASE_URL ?? '/'
    config.resolve ??= {}
    config.resolve.alias = {
      ...(config.resolve.alias as Record<string, string> ?? {}),
      '@': resolve(__dirname, '../src')
    }
    return config
  }
}

export default config
