using Dims.Api.Telemetry;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Hosting.Internal;
using OpenTelemetry.Trace;

namespace Dims.Tests;

public class TelemetryTests
{
    // Well-formed but fake: nothing is sent during the test.
    private const string FakeConnectionString =
        "InstrumentationKey=00000000-0000-0000-0000-000000000000;IngestionEndpoint=https://localhost/";

    private static IConfiguration Config(params (string Key, string? Value)[] values) =>
        new ConfigurationBuilder().AddInMemoryCollection(values.Select(v => new KeyValuePair<string, string?>(v.Key, v.Value))).Build();

    private static IHostEnvironment Env(string name = "Test") => new HostingEnvironment { EnvironmentName = name, ApplicationName = "Dims.Api" };

    [Fact]
    public void Telemetry_is_off_without_a_connection_string()
    {
        var services = new ServiceCollection();

        Assert.False(services.AddDimsTelemetry(Config(), Env()));
        Assert.DoesNotContain(services, d => d.ServiceType == typeof(TracerProvider));
    }

    [Fact]
    public void Blank_connection_strings_are_ignored()
    {
        Assert.False(new ServiceCollection().AddDimsTelemetry(Config(("APPLICATIONINSIGHTS_CONNECTION_STRING", "  ")), Env()));
    }

    [Theory]
    [InlineData("APPLICATIONINSIGHTS_CONNECTION_STRING")]
    [InlineData("ApplicationInsights:ConnectionString")]
    public void Telemetry_is_on_when_a_connection_string_is_configured(string key)
    {
        var services = new ServiceCollection();

        Assert.True(services.AddDimsTelemetry(Config((key, FakeConnectionString)), Env()));
        Assert.Contains(services, d => d.ServiceType == typeof(TracerProvider));
    }

    [Fact]
    public void The_standard_environment_variable_wins_over_appsettings()
    {
        var config = Config(("APPLICATIONINSIGHTS_CONNECTION_STRING", "from-env"), ("ApplicationInsights:ConnectionString", "from-appsettings"));

        Assert.Equal("from-env", TelemetryExtensions.GetConnectionString(config));
    }
}
