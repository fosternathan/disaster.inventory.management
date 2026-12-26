using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Branding;
using System.Text.Json;
using Dims.Domain.Entities;

namespace Dims.Api.Controllers;

/// <summary>The logo, names and colour of this installation. Everyone signed in can read them; only an Admin can change them.</summary>
[ApiController]
[Route("api/branding")]
public partial class BrandingController(IApplicationDbContext db) : ControllerBase
{
    /// <summary>Largest image accepted, in bytes (it is stored in the database and sent to every browser).</summary>
    public const int MaxLogoBytes = 256 * 1024;

    public sealed record BrandingDto(string? LogoDataUrl, string AppName = "", string ShortName = "", string Color = "",
        Dictionary<string, string>? Menu = null, List<TermDto>? Terms = null);

    public sealed record SetLogoDto(string? DataUrl);

    [HttpGet]
    [AllowDrUser]
    public async Task<ActionResult<BrandingDto>> Get(CancellationToken ct)
    {
        var value = await db.AppSettings.AsNoTracking().Where(s => s.Key == AppSettingKeys.HeaderLogo).Select(s => s.Value).FirstOrDefaultAsync(ct);
        var own = await Customization.ReadAsync(db, ct);
        return new BrandingDto(string.IsNullOrWhiteSpace(value) ? null : value, own.AppName, own.ShortName, own.Color, own.Menu ?? [], own.Terms ?? []);
    }

    [HttpPut("customization")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<BrandingDto>> Customize(Customization dto, CancellationToken ct)
    {
        var own = dto.Cleaned();
        if (own.Problem() is { } problem) return BadRequest(problem);
        var setting = await db.AppSettings.FirstOrDefaultAsync(s => s.Key == AppSettingKeys.Customization, ct);
        if (setting is null)
        {
            setting = new AppSetting { Key = AppSettingKeys.Customization, Description = "Names and colour (managed on the Settings page)." };
            db.AppSettings.Add(setting);
        }
        setting.Value = JsonSerializer.Serialize(own);
        await db.SaveChangesAsync(ct);
        return await Get(ct);
    }

    [HttpPut("logo")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<BrandingDto>> SetLogo(SetLogoDto dto, CancellationToken ct)
    {
        if (!TryValidateLogo(dto.DataUrl, out var error)) return BadRequest(error);

        var setting = await db.AppSettings.FirstOrDefaultAsync(s => s.Key == AppSettingKeys.HeaderLogo, ct);
        if (setting is null)
        {
            setting = new AppSetting { Key = AppSettingKeys.HeaderLogo, Description = "Header logo image (managed on the Settings page)." };
            db.AppSettings.Add(setting);
        }
        setting.Value = dto.DataUrl!.Trim();
        await db.SaveChangesAsync(ct);
        return new BrandingDto(setting.Value);
    }

    /// <summary>Goes back to the built-in logo.</summary>
    [HttpDelete("logo")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<BrandingDto>> ResetLogo(CancellationToken ct)
    {
        var setting = await db.AppSettings.FirstOrDefaultAsync(s => s.Key == AppSettingKeys.HeaderLogo, ct);
        if (setting is not null && setting.Value.Length > 0)
        {
            setting.Value = string.Empty;
            await db.SaveChangesAsync(ct);
        }
        return new BrandingDto(null);
    }

    [GeneratedRegex("^data:(image/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$")]
    private static partial Regex DataUrlPattern();

    /// <summary>
    /// A PNG, JPEG or WebP image as a base64 data URL, no larger than <see cref="MaxLogoBytes"/>, whose bytes really are that type.
    /// SVG is refused: it can carry script.
    /// </summary>
    public static bool TryValidateLogo(string? dataUrl, out string error)
    {
        error = string.Empty;
        var match = DataUrlPattern().Match(dataUrl?.Trim() ?? string.Empty);
        if (!match.Success) { error = "The logo must be a PNG, JPEG or WebP image."; return false; }

        byte[] bytes;
        try { bytes = Convert.FromBase64String(match.Groups[2].Value); }
        catch (FormatException) { error = "The logo image is not valid."; return false; }

        if (bytes.Length > MaxLogoBytes) { error = $"The logo must be smaller than {MaxLogoBytes / 1024} KB."; return false; }

        var type = match.Groups[1].Value;
        var matches = type switch
        {
            "image/png" => bytes.AsSpan().StartsWith(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }),
            "image/jpeg" => bytes.AsSpan().StartsWith(new byte[] { 0xFF, 0xD8, 0xFF }),
            _ => bytes.Length > 12 && bytes.AsSpan(0, 4).SequenceEqual("RIFF"u8) && bytes.AsSpan(8, 4).SequenceEqual("WEBP"u8),
        };
        if (!matches) { error = "The file is not the type of image it says it is."; return false; }
        return true;
    }
}
