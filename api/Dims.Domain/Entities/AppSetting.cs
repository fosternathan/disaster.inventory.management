using Dims.Domain.Common;

namespace Dims.Domain.Entities;

/// <summary>
/// One admin-managed application setting (key/value), e.g. the "From" address for outbound email.
/// Auditable, so every change shows up on the admin Logs page. The set of known keys lives in
/// <see cref="AppSettingKeys"/>; new settings are added there and appear automatically.
/// </summary>
public class AppSetting : AuditableEntity
{
    public string Key { get; set; } = string.Empty;
    public string Value { get; set; } = string.Empty;
    public string? Description { get; set; }
}
