using Microsoft.Extensions.Configuration;

namespace Dims.Tests;

/// <summary>Builds the configuration the settings readers take, for example the Key Vault-backed credentials.</summary>
internal static class TestConfiguration
{
    public static IConfiguration Of(params (string Key, string Value)[] values) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(values.Select(v => new KeyValuePair<string, string?>(v.Key, v.Value)))
            .Build();
}
