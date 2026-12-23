using System.Text.Json;
using System.Text.RegularExpressions;
using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// The signed-in user's own UI preferences (theme, navigation state, grid columns), kept in the database so they follow the user
/// to other computers. Every role may read and write their own; nobody can reach another user's.
/// </summary>
[ApiController]
[AllowDrUser]
[Route("api/me/preferences")]
public partial class UserPreferencesController(IApplicationDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    public const int MaxValueLength = 20_000;
    public const int MaxPreferencesPerUser = 200;

    public record PreferenceValueDto(string Value);

    [GeneratedRegex("^[A-Za-z0-9:._-]{1,100}$")]
    private static partial Regex KeyPattern();

    private string Owner => currentUser.UserName.Trim().ToLowerInvariant();

    /// <summary>Every preference the user has saved, as key to JSON text.</summary>
    [HttpGet]
    public async Task<Dictionary<string, string>> Get(CancellationToken ct = default)
    {
        var owner = Owner;
        return await db.UserPreferences.AsNoTracking().Where(p => p.UserName == owner).ToDictionaryAsync(p => p.Key, p => p.Value, ct);
    }

    /// <summary>Creates or replaces one preference.</summary>
    [HttpPut("{key}")]
    public async Task<IActionResult> Put(string key, [FromBody] PreferenceValueDto body, CancellationToken ct = default)
    {
        if (!KeyPattern().IsMatch(key)) return BadRequest("Invalid preference key.");
        if (body.Value is null || body.Value.Length > MaxValueLength) return BadRequest($"The value must be 1 to {MaxValueLength} characters.");
        if (!IsJson(body.Value)) return BadRequest("The value must be valid JSON.");

        var owner = Owner;
        var existing = await db.UserPreferences.FirstOrDefaultAsync(p => p.UserName == owner && p.Key == key, ct);
        if (existing is null)
        {
            if (await db.UserPreferences.CountAsync(p => p.UserName == owner, ct) >= MaxPreferencesPerUser)
                return BadRequest("Too many saved preferences.");
            db.UserPreferences.Add(new UserPreference { UserName = owner, Key = key, Value = body.Value, UpdatedAtUtc = DateTime.UtcNow });
        }
        else
        {
            existing.Value = body.Value;
            existing.UpdatedAtUtc = DateTime.UtcNow;
        }

        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>Forgets one preference so the default applies again. Succeeds when it was never saved.</summary>
    [HttpDelete("{key}")]
    public async Task<IActionResult> Delete(string key, CancellationToken ct = default)
    {
        var owner = Owner;
        var existing = await db.UserPreferences.Where(p => p.UserName == owner && p.Key == key).ToListAsync(ct);
        if (existing.Count > 0)
        {
            db.UserPreferences.RemoveRange(existing);
            await db.SaveChangesAsync(ct);
        }
        return NoContent();
    }

    /// <summary>Resets everything: forgets all of the user's saved preferences so every default applies again.</summary>
    [HttpDelete]
    public async Task<IActionResult> DeleteAll(CancellationToken ct = default)
    {
        var owner = Owner;
        var all = await db.UserPreferences.Where(p => p.UserName == owner).ToListAsync(ct);
        if (all.Count > 0)
        {
            db.UserPreferences.RemoveRange(all);
            await db.SaveChangesAsync(ct);
        }
        return NoContent();
    }

    private static bool IsJson(string text)
    {
        try { using var _ = JsonDocument.Parse(text); return true; }
        catch (JsonException) { return false; }
    }
}
