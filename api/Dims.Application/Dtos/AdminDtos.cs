namespace Dims.Application.Dtos;

public record AppSettingDto(
    int Id,
    string Key,
    string Value,
    string? Description,
    DateTime ModifiedAtUtc,
    string ModifiedBy,
    bool IsSecret = false,
    string? DisplayName = null);

public record UpdateAppSettingDto(string Value);

public record AuditLogEntryDto(
    long Id,
    string EntityName,
    int EntityId,
    string FieldName,
    string? OldValue,
    string? NewValue,
    string ChangeType,
    string ChangedBy,
    DateTime ChangedAtUtc);

public record LookupValueDto(int Id, string Category, string Code, string Name, int SortOrder, bool IsActive, bool IsRequired);

public record UpsertLookupValueDto(string Category, string? Code, string Name, int SortOrder, bool IsActive);

public record ReportDto(int Id, string DisplayName, string EmbedUrl, string Icon, bool AdminOnly, bool ShowOnHome, bool ShowInNav, int SortOrder, string? BuiltInReport = null, bool ShowPowerBiButton = true);

/// <summary>EmbedUrl may be a plain URL or the full iframe embed code; the server extracts the src. It may be blank only when BuiltInReport names a built-in screen.</summary>
public record UpsertReportDto(string DisplayName, string EmbedUrl, string? Icon, bool AdminOnly, bool ShowOnHome, bool ShowInNav, string? BuiltInReport = null, bool ShowPowerBiButton = true);

/// <summary>Report ids in their new display order.</summary>
public record ReorderReportsDto(List<int> Ids);
