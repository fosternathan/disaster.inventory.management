namespace Dims.Domain.Common;

/// <summary>
/// Base for every entity that needs field-level audit history captured on save
/// plus a quick
/// created/modified stamp.
/// </summary>
public abstract class AuditableEntity
{
    public int Id { get; set; }

    public DateTime CreatedAtUtc { get; set; }
    public string CreatedBy { get; set; } = string.Empty;
    public DateTime ModifiedAtUtc { get; set; }
    public string ModifiedBy { get; set; } = string.Empty;
}
