using Azure;
using Azure.Identity;
using Azure.Security.KeyVault.Secrets;
using Dims.Domain.Secrets;
using Microsoft.Extensions.Configuration;

namespace Dims.Api.Services;

/// <summary>
/// Copies the API's credentials from the environment's Key Vault into configuration at startup, under the keys in
/// <see cref="AppSecrets.KeyVaultMap"/>. Does nothing when <c>KeyVault:Uri</c> is not set (local development reads the same keys
/// from user secrets or environment variables). A secret that does not exist yet is skipped, so the API still starts; the
/// feature that needs it reports it as not configured. Problems are returned for the caller to log, never thrown.
/// </summary>
public static class KeyVaultSecretLoader
{
    public static IReadOnlyList<string> Load(IConfigurationManager configuration)
    {
        var problems = new List<string>();
        if (configuration["KeyVault:Uri"] is not { Length: > 0 } vaultUri) return problems;

        var client = new SecretClient(new Uri(vaultUri), new DefaultAzureCredential());
        var loaded = new Dictionary<string, string?>();
        foreach (var (secretName, configKey) in AppSecrets.KeyVaultMap)
        {
            try
            {
                loaded[configKey] = client.GetSecret(secretName).Value.Value;
            }
            catch (RequestFailedException ex) when (ex.Status == 404)
            {
                // Not created yet; scripts/Set-AppSecrets.ps1 creates it with the placeholder value.
            }
            catch (Exception ex)
            {
                problems.Add($"Could not read the Key Vault secret '{secretName}': {ex.Message}");
            }
        }

        configuration.AddInMemoryCollection(loaded);
        return problems;
    }
}
