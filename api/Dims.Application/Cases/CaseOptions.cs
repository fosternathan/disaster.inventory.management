using System.Text.Json;
using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Dims.Application.Cases;

/// <summary>
/// How this installation handles cases: whether they are sealed, and how they look on the Inventory list. Colors are names, which the
/// web app draws to suit its light and dark themes.
/// </summary>
public record CaseOptions(bool UseSeals = true, string SealedColor = "Green", string OpenColor = "Blue", string MaintenanceColor = "Yellow",
    string CaseWeight = "Semibold", bool CaseItalic = false)
{
    public const string NoColor = "None";
    public static readonly string[] Colors = [NoColor, "Green", "Blue", "Yellow", "Orange", "Red", "Pink", "Purple", "Teal", "Brown"];
    public static readonly string[] Weights = ["Regular", "Semibold", "Bold"];

    public static async Task<CaseOptions> ReadAsync(IApplicationDbContext db, CancellationToken ct)
    {
        var json = await db.AppSettings.AsNoTracking().Where(s => s.Key == AppSettingKeys.CaseOptions).Select(s => s.Value).FirstOrDefaultAsync(ct);
        return string.IsNullOrWhiteSpace(json) ? new() : JsonSerializer.Deserialize<CaseOptions>(json) ?? new();
    }

    /// <summary>What is wrong with it, or null.</summary>
    public string? Problem()
    {
        string[] used = UseSeals ? [SealedColor, OpenColor, MaintenanceColor] : [OpenColor, MaintenanceColor];
        if (used.Append(SealedColor).Any(c => !Colors.Contains(c))) return "Choose one of the colors listed.";
        if (used.Where(c => c != NoColor).GroupBy(c => c).Any(g => g.Count() > 1)) return "Choose a different color for each, so they can be told apart.";
        return Weights.Contains(CaseWeight) ? null : "Choose one of the weights listed.";
    }
}
