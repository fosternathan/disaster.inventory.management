namespace Dims.Domain.Entities;

/// <summary>
/// The settings the app keeps in the database and shows on the Settings page. Add an entry here to introduce a new setting.
/// Credentials and the email settings are not here: they are environment configuration in Key
/// Vault (see Dims.Domain.Secrets.AppSecrets). Who may sign in, and with which role, is managed on the Users page
/// (AppUser), not here.
/// </summary>
public static class AppSettingKeys
{
    public const string EmailFrom = "EmailFrom";

    /// <summary>
    /// The header logo, as a data URL. Not in <see cref="Known"/> (so it is not a row on the Settings page): it is managed by the
    /// Header logo card and the branding endpoints, and never written to the audit log in full.
    /// </summary>
    public const string HeaderLogo = "HeaderLogo";
    /// <summary>This installation's own names and color, as JSON (managed on the Settings page).</summary>
    public const string Customization = "Customization";
    /// <summary>Whether cases have seals, and how cases look on the Inventory list, as JSON (its own page under Settings).</summary>
    public const string CaseOptions = "CaseOptions";
    /// <summary>"true" when hotels are also read from Disaster Lodging Management, and the address of its API. Both have their own card on the Settings page.</summary>
    public const string LodgingHotelsEnabled = "LodgingHotelsEnabled";
    public const string LodgingApiUrl = "LodgingApiUrl";

    public static readonly IReadOnlyList<(string Key, string DisplayName, string Description)> Known =
    [
        (EmailFrom, "Email From", "Mailbox that outbound application email is sent from."),
    ];

    /// <summary>
    /// Settings whose values must never be returned to the browser or written to the audit log. Empty now that credentials
    /// live in Key Vault; kept so a future secret stored in the database is masked by default.
    /// </summary>
    public static readonly IReadOnlySet<string> Secrets =
        new HashSet<string>(StringComparer.OrdinalIgnoreCase);

    public static bool IsSecret(string key) => Secrets.Contains(key);

    /// <summary>The audit log records that these changed, but not the value (secrets, and the logo image).</summary>
    public static bool IsValueHidden(string key) => IsSecret(key) || string.Equals(key, HeaderLogo, StringComparison.OrdinalIgnoreCase)
        || string.Equals(key, Customization, StringComparison.OrdinalIgnoreCase);

    /// <summary>The friendly name shown on the Settings page; falls back to the key for an unknown setting.</summary>
    public static string DisplayNameFor(string key) =>
        Known.FirstOrDefault(k => string.Equals(k.Key, key, StringComparison.OrdinalIgnoreCase)).DisplayName ?? key;
}
