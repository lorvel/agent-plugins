// The demo mod's type contract: assemble.sh copies it to types/index.d.ts.
export type ShownState = number

declare module 'claude-code' {
  interface PluginState {
    'lorvel-band-demo': { shown: ShownState }
  }
}
