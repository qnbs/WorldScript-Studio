/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 'false' when a static host serves the root base without the Claude relay (the Docker image, #1336). */
  readonly VITE_SERVERLESS_PROXY?: string;
}

// QNBS-v3: Allow ?raw imports for WGSL compute shader sources (bundled as strings by Vite)
declare module '*.wgsl?raw' {
  const source: string;
  export default source;
}
