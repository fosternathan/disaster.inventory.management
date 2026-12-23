using Dims.Api.Auth;
using Microsoft.AspNetCore.Authorization;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>Admin-only application settings (key/value). Every endpoint requires the Admin role.</summary>
[ApiController]
[Route("api/settings")]
public class SettingsController : ControllerBase
{
    private const string SecretMask = "********";

    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;

    private readonly ISecretProtector? _secrets;

    public SettingsController(IApplicationDbContext db, ICurrentUserService currentUser, ISecretProtector? secrets = null)
    {
        _db = db;
        _currentUser = currentUser;
        _secrets = secrets;
    }

    [HttpGet]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<AppSettingDto>>> GetAll(CancellationToken ct)
    {
        var known = AppSettingKeys.Known.Select(k => k.Key).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var items = await _db.AppSettings.AsNoTracking().ToListAsync(ct);
        // Retired keys left behind in the table (e.g. from earlier email options) aren't shown.
        return items.Where(s => known.Contains(s.Key)).Select(ToDto).OrderBy(s => s.Key, StringComparer.OrdinalIgnoreCase).ToList();
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<AppSettingDto>> Update(int id, UpdateAppSettingDto dto, CancellationToken ct)
    {
        var entity = await _db.AppSettings.FindAsync([id], ct);
        if (entity is null) return NotFound();

        var value = dto.Value?.Trim() ?? string.Empty;
        // The browser is shown a mask for a saved secret; if that mask is sent back unchanged, keep the real value rather than saving the mask over it.
        if (AppSettingKeys.IsSecret(entity.Key) && value == SecretMask) return ToDto(entity);

        // Secrets are encrypted before they are stored; everything else is saved as typed.
        entity.Value = AppSettingKeys.IsSecret(entity.Key) && _secrets is not null ? _secrets.Protect(value) : value;
        await _db.SaveChangesAsync(ct);
        return ToDto(entity);
    }

    /// <summary>Secret values are never sent to the browser: a saved secret shows as a mask, an unset one as empty.</summary>
    private static AppSettingDto ToDto(AppSetting s)
    {
        var secret = AppSettingKeys.IsSecret(s.Key);
        var value = secret && s.Value.Length > 0 ? SecretMask : s.Value;
        return new(s.Id, s.Key, value, s.Description, s.ModifiedAtUtc, s.ModifiedBy, secret, AppSettingKeys.DisplayNameFor(s.Key));
    }
}
