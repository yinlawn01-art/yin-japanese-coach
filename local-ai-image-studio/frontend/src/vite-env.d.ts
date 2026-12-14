/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string;
}

interface Window {
  studio?: {
    apiBase?: string;
    platform?: string;
  };
}
