/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  /** "Test" or "Production". */
  readonly VITE_APP_ENVIRONMENT?: string;
  /** Web app Application Insights connection string; telemetry is disabled when unset. */
  readonly VITE_APPINSIGHTS_CONNECTION_STRING?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
