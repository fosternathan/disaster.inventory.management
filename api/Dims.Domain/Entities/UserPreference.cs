namespace Dims.Domain.Entities;

/// <summary>
/// One saved UI preference for one user (theme, navigation state, a grid's columns...), so it follows them to any computer.
/// Not an <see cref="Common.AuditableEntity"/>: these change constantly and are not business data, so they stay out of the audit log.
/// </summary>
public class UserPreference
{
    public int Id { get; set; }

    /// <summary>The signed-in user's name/email as the API sees it, lower-cased.</summary>
    public string UserName { get; set; } = string.Empty;

    /// <summary>What the preference is, e.g. "theme" or "grid:inventory".</summary>
    public string Key { get; set; } = string.Empty;

    /// <summary>The preference as JSON; the web app owns its shape.</summary>
    public string Value { get; set; } = string.Empty;

    public DateTime UpdatedAtUtc { get; set; }
}
