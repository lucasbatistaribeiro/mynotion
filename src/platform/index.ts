import type { Platform } from './types'

declare global {
  interface Window {
    mynotion: Omit<Platform, 'assetUrl'>
  }
}

export const platform: Platform = {
  ...window.mynotion,
  assetUrl: (path) => `cofre://arquivo/${path.split('/').map(encodeURIComponent).join('/')}`
}

export type * from './types'
