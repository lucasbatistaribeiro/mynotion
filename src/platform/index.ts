import type { Platform } from './types'

declare global {
  interface Window {
    mynotion: Omit<Platform, 'assetUrl'>
  }
}

export const platform: Platform = {
  ...window.mynotion,
  assetUrl: (path, version) => `cofre://arquivo/${path.split('/').map(encodeURIComponent).join('/')}${version ? `?v=${version}` : ''}`
}

export type * from './types'
