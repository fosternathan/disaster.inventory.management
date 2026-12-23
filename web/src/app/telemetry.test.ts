import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ITelemetryItem } from '@microsoft/applicationinsights-web'

const sdk = vi.hoisted(() => ({
  instances: [] as { config: unknown; loadAppInsights: ReturnType<typeof vi.fn>; addTelemetryInitializer: ReturnType<typeof vi.fn>; trackPageView: ReturnType<typeof vi.fn>; trackException: ReturnType<typeof vi.fn> }[],
}))

vi.mock('@microsoft/applicationinsights-web', () => ({
  ApplicationInsights: vi.fn(function (this: Record<string, unknown>, { config }: { config: unknown }) {
    const instance = { config, loadAppInsights: vi.fn(), addTelemetryInitializer: vi.fn(), trackPageView: vi.fn(), trackException: vi.fn() }
    sdk.instances.push(instance)
    return instance
  }),
}))

async function loadModule() {
  vi.resetModules()
  return import('./telemetry')
}

describe('web telemetry', () => {
  beforeEach(() => { sdk.instances.length = 0 })

  it.each([undefined, '', '   '])('stays off without a connection string (%j)', async (connectionString) => {
    const { initTelemetry, trackError } = await loadModule()

    expect(initTelemetry({ connectionString })).toBeNull()
    trackError(new Error('ignored'))
    expect(sdk.instances).toHaveLength(0)
  })

  it('starts the SDK once, tracks the first page view, and stamps role + environment', async () => {
    const { initTelemetry, CLOUD_ROLE_NAME } = await loadModule()

    const first = initTelemetry({ connectionString: 'InstrumentationKey=x', apiBaseUrl: 'https://api.example.org/api', environment: 'Production' })
    const second = initTelemetry({ connectionString: 'InstrumentationKey=x' })

    expect(first).toBe(second)
    expect(sdk.instances).toHaveLength(1)
    const [instance] = sdk.instances
    expect(instance.loadAppInsights).toHaveBeenCalled()
    expect(instance.trackPageView).toHaveBeenCalledTimes(1)

    const initializer = instance.addTelemetryInitializer.mock.calls[0][0] as (item: ITelemetryItem) => boolean
    const item: ITelemetryItem = { name: 'PageView' }
    expect(initializer(item)).toBe(true)
    expect(item.tags!['ai.cloud.role']).toBe(CLOUD_ROLE_NAME)
    expect(item.data).toEqual({ environment: 'Production' })
  })

  it('only sends correlation headers to the API host and tracks route changes', async () => {
    const { buildTelemetryConfig } = await loadModule()

    const config = buildTelemetryConfig({ connectionString: 'cs', apiBaseUrl: 'https://dims-api.azurecontainerapps.io/api' })

    expect(config.correlationHeaderDomains).toEqual(['dims-api.azurecontainerapps.io'])
    expect(config.enableAutoRouteTracking).toBe(true)
    expect(config.enableCorsCorrelation).toBe(true)
    expect(config.disableCookiesUsage).toBe(true)
  })

  it('sends no correlation headers when the API URL is missing or invalid', async () => {
    const { buildTelemetryConfig } = await loadModule()

    expect(buildTelemetryConfig({ connectionString: 'cs' }).correlationHeaderDomains).toEqual([])
    expect(buildTelemetryConfig({ connectionString: 'cs', apiBaseUrl: 'not a url' }).correlationHeaderDomains).toEqual([])
  })

  it('reports handled errors once started', async () => {
    const { initTelemetry, trackError } = await loadModule()
    initTelemetry({ connectionString: 'InstrumentationKey=x' })

    trackError('save failed', { screen: 'Clients' })

    const [{ exception, properties }] = sdk.instances[0].trackException.mock.calls[0]
    expect(exception).toEqual(new Error('save failed'))
    expect(properties).toEqual({ screen: 'Clients' })
  })
})
