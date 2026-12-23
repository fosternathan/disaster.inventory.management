import { ApplicationInsights, type ITelemetryItem } from '@microsoft/applicationinsights-web';

/** Shown as the "Cloud role name" in Application Insights, next to the API's "dims-api". */
export const CLOUD_ROLE_NAME = 'dims-web';

export interface TelemetrySettings {
  /** The web app's Application Insights connection string (from infra/main.bicep). Telemetry is off when blank. */
  connectionString?: string;
  /** API base URL — its host gets W3C trace headers so browser calls join the API's end-to-end transactions. */
  apiBaseUrl?: string;
  /** "Test" or "Production", stamped on every item so environments can be told apart. */
  environment?: string;
}

let appInsights: ApplicationInsights | null = null;

function hostOf(url?: string): string | null {
  if (!url) return null;
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

/** Builds the SDK configuration; split out so it can be unit tested without loading the SDK. */
export function buildTelemetryConfig({ connectionString, apiBaseUrl }: TelemetrySettings) {
  const apiHost = hostOf(apiBaseUrl);
  return {
    connectionString: connectionString!,
    // SPA: record a page view for every client-side route change, not just the first load.
    enableAutoRouteTracking: true,
    // Correlate browser → API calls (traceparent/Request-Id headers). Limited to the API host so no
    // tracing headers are sent to third parties (e.g. map tiles, geocoding).
    enableCorsCorrelation: true,
    distributedTracingMode: 2, // DistributedTracingModes.AI_AND_W3C
    correlationHeaderDomains: apiHost ? [apiHost] : [],
    enableRequestHeaderTracking: false,
    enableResponseHeaderTracking: false,
    disableCookiesUsage: true,
  };
}

/** Adds the cloud role and environment to every telemetry item. */
export function stampTelemetryItem(item: ITelemetryItem, environment: string): boolean {
  item.tags = item.tags ?? {};
  item.tags['ai.cloud.role'] = CLOUD_ROLE_NAME;
  item.data = { ...item.data, environment };
  return true;
}

/**
 * Starts Application Insights in the browser: page views (per route), unhandled exceptions, failed and slow
 * API calls (fetch/XHR dependencies), and browser timings. No-op when no connection string is configured
 * (local dev, tests).
 */
export function initTelemetry(settings: TelemetrySettings = {
  connectionString: import.meta.env.VITE_APPINSIGHTS_CONNECTION_STRING,
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL,
  environment: import.meta.env.VITE_APP_ENVIRONMENT,
}): ApplicationInsights | null {
  if (!settings.connectionString?.trim()) return null;
  if (appInsights) return appInsights;

  const environment = settings.environment?.trim() || 'Test';
  appInsights = new ApplicationInsights({ config: buildTelemetryConfig(settings) });
  appInsights.loadAppInsights();
  appInsights.addTelemetryInitializer((item) => stampTelemetryItem(item, environment));
  appInsights.trackPageView();
  return appInsights;
}

/** Reports a handled error (e.g. a failed save the user saw) — no-op when telemetry is off. */
export function trackError(error: unknown, properties?: Record<string, string>): void {
  if (!appInsights) return;
  appInsights.trackException({ exception: error instanceof Error ? error : new Error(String(error)), properties });
}
