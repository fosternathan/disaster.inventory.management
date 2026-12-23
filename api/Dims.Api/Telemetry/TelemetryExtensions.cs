using Azure.Monitor.OpenTelemetry.AspNetCore;
using OpenTelemetry.Resources;

namespace Dims.Api.Telemetry;

/// <summary>
/// Application Insights via the Azure Monitor OpenTelemetry distro: incoming requests, outgoing HTTP and SQL
/// dependencies, exceptions, and every ILogger log are exported to the environment's API Application Insights
/// resource (provisioned in infra/main.bicep). Off unless a connection string is configured, so local
/// development and tests never send telemetry.
/// </summary>
public static class TelemetryExtensions
{
    /// <summary>Shown as the "Cloud role name" in Application Insights (Application Map, filters).</summary>
    public const string CloudRoleName = "dims-api";

    /// <summary>Standard App Service / Container Apps setting name, then the appsettings.json form.</summary>
    public static string? GetConnectionString(IConfiguration configuration) =>
        new[] { configuration["APPLICATIONINSIGHTS_CONNECTION_STRING"], configuration["ApplicationInsights:ConnectionString"] }
            .FirstOrDefault(value => !string.IsNullOrWhiteSpace(value));

    /// <returns>Whether telemetry was enabled.</returns>
    public static bool AddDimsTelemetry(this IServiceCollection services, IConfiguration configuration, IHostEnvironment environment)
    {
        var connectionString = GetConnectionString(configuration);
        if (connectionString is null) return false;

        services.AddOpenTelemetry()
            .ConfigureResource(resource => resource
                .AddService(serviceName: CloudRoleName, serviceVersion: typeof(TelemetryExtensions).Assembly.GetName().Version?.ToString())
                .AddAttributes([new KeyValuePair<string, object>("deployment.environment", environment.EnvironmentName)]))
            .UseAzureMonitor(options => options.ConnectionString = connectionString);
        return true;
    }
}
