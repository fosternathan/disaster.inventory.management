using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Dims.Application.Branding;

/// <summary>A word this organization says differently, such as "Disaster Response" for "Incident".</summary>
public record TermDto(string From, string To);

/// <summary>What one installation calls things. Anything left empty keeps the built-in value.</summary>
public record Customization(string AppName = "", string ShortName = "", string Color = "", Dictionary<string, string>? Menu = null, List<TermDto>? Terms = null)
{
    public const string DefaultName = "Disaster Inventory Management System";

    public string Name => AppName.Length > 0 ? AppName : DefaultName;

    public static async Task<Customization> ReadAsync(IApplicationDbContext db, CancellationToken ct)
    {
        var json = await db.AppSettings.AsNoTracking().Where(s => s.Key == AppSettingKeys.Customization).Select(s => s.Value).FirstOrDefaultAsync(ct);
        return string.IsNullOrWhiteSpace(json) ? new() : JsonSerializer.Deserialize<Customization>(json) ?? new();
    }

    /// <summary>Trims everything and drops the empty entries.</summary>
    public Customization Cleaned() => new(
        AppName?.Trim() ?? "", ShortName?.Trim() ?? "", Color?.Trim().ToLowerInvariant() ?? "",
        (Menu ?? []).Where(m => !string.IsNullOrWhiteSpace(m.Value)).ToDictionary(m => m.Key, m => m.Value.Trim()),
        (Terms ?? []).Select(t => new TermDto(t.From?.Trim() ?? "", t.To?.Trim() ?? "")).Where(t => t.From.Length > 0 || t.To.Length > 0).ToList());

    /// <summary>What is wrong with it, or null. Call on a cleaned value.</summary>
    public string? Problem()
    {
        if (AppName.Length > 60) return "The name can be at most 60 characters.";
        if (ShortName.Length > 12) return "The short name can be at most 12 characters.";
        if (Color.Length > 0 && !Regex.IsMatch(Color, "^#[0-9a-f]{6}$")) return "The colour is written like #0f766e.";
        if (Color.Length > 0 && ContrastWithWhite(Color) < 3) return "That colour is too light for white text on it. Choose a darker one.";
        if (Menu!.Count > 40 || Menu.Any(m => !m.Key.StartsWith('/') || m.Key.Length > 40 || m.Value.Length > 40)) return "A menu name can be at most 40 characters.";
        if (Terms!.Count > 20) return "At most 20 words can be replaced.";
        if (Terms.Any(t => t.From.Length is < 2 or > 40 || t.To.Length is < 1 or > 40)) return "Each replaced word needs 2 to 40 characters and what to say instead.";
        if (Terms.GroupBy(t => t.From, StringComparer.OrdinalIgnoreCase).Any(g => g.Count() > 1)) return "Each word can be replaced only once.";
        return null;
    }

    private static double ContrastWithWhite(string hex)
    {
        double Channel(int at)
        {
            var c = int.Parse(hex.AsSpan(at, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture) / 255.0;
            return c <= 0.04045 ? c / 12.92 : Math.Pow((c + 0.055) / 1.055, 2.4);
        }
        return 1.05 / (0.2126 * Channel(1) + 0.7152 * Channel(3) + 0.0722 * Channel(5) + 0.05);
    }
}
