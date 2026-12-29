namespace Dims.Domain.Secrets;

/// <summary>
/// Environment configuration the API reads from configuration rather than from the database: credentials and the email settings. In Azure they live in the environment's Key Vault (set with
/// scripts/Set-AppSecrets.ps1) and are loaded at startup; locally they come from user secrets or environment variables under
/// the same configuration keys.
/// </summary>
public static class AppSecrets
{
    /// <summary>The value the secrets script creates before a real one is set. Treated as "not configured".</summary>
    public const string Placeholder = "CHANGE-ME";

    // Configuration keys.
    public const string EmailSmtpHost = "Email:SmtpHost";
    public const string EmailSmtpPort = "Email:SmtpPort";
    public const string EmailSmtpUsername = "Email:SmtpUsername";
    public const string EmailSmtpPassword = "Email:SmtpPassword";
    /// <summary>The key this server sends to Disaster Lodging Management to read hotels. Lodging holds the same value under the same name.</summary>
    public const string LodgingApiKey = "LodgingApi:Key";

    /// <summary>
    /// Key Vault secret name for each configuration key the API loads. Key Vault names allow only letters, digits and hyphens,
    /// so ":" becomes "--" (the convention the .NET Key Vault configuration provider uses).
    /// </summary>
    public static readonly IReadOnlyList<(string SecretName, string ConfigKey)> KeyVaultMap =
    [
        ("Email--SmtpHost", EmailSmtpHost),
        ("Email--SmtpPort", EmailSmtpPort),
        ("Email--SmtpUsername", EmailSmtpUsername),
        ("Email--SmtpPassword", EmailSmtpPassword),
        ("LodgingApi--Key", LodgingApiKey),
    ];

    /// <summary>The value if it is a real one; empty for a missing, blank or still-placeholder value.</summary>
    public static string Usable(string? value) =>
        string.IsNullOrWhiteSpace(value) || string.Equals(value.Trim(), Placeholder, StringComparison.Ordinal) ? string.Empty : value.Trim();
}
