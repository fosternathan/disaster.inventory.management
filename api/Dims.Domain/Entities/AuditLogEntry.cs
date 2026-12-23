namespace Dims.Domain.Entities;

/// <summary>
/// One field-level change on one entity: who changed what, when, and the old/new value.
/// Written automatically by the DbContext on every save of an AuditableEntity.
/// </summary>
public class AuditLogEntry
{
    public long Id { get; set; }
    public string EntityName { get; set; } = string.Empty;
    public int EntityId { get; set; }
    public string FieldName { get; set; } = string.Empty;
    public string? OldValue { get; set; }
    public string? NewValue { get; set; }
    public string ChangeType { get; set; } = string.Empty; // Added, Modified, Deleted
    public string ChangedBy { get; set; } = string.Empty;
    public DateTime ChangedAtUtc { get; set; }
}
