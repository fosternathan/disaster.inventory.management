using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>Whether hotels are read from the Disaster Lodging Management System, and from where. Admin only.</summary>
[ApiController]
[Route("api/settings/lodging")]
[Authorize(Policy = Policies.Admin)]
public class LodgingSettingsController(IApplicationDbContext db, ILodgingHotels lodging) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<LodgingSettingsDto>> Get(CancellationToken ct)
    {
        var (enabled, url) = await LodgingHotelsClient.ReadAsync(db, ct);
        return new LodgingSettingsDto(enabled, url, lodging.HasKey);
    }

    [HttpPut]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<LodgingSettingsDto>> Update(UpdateLodgingSettingsDto dto, CancellationToken ct)
    {
        var url = string.Empty;
        if (!string.IsNullOrWhiteSpace(dto.ApiUrl) && !LodgingHotelsClient.TryCleanUrl(dto.ApiUrl, out url))
            return BadRequest("Enter the API address as https://, for example https://lodging-api.example.org/api.");
        if (dto.Enabled && url.Length == 0) return BadRequest("Enter the API address before turning this on.");

        await SetAsync(AppSettingKeys.LodgingHotelsEnabled, dto.Enabled ? "true" : "false", "Offer hotels from Disaster Lodging Management (managed on the Settings page).", ct);
        await SetAsync(AppSettingKeys.LodgingApiUrl, url, "Address of the Disaster Lodging Management API (managed on the Settings page).", ct);
        await db.SaveChangesAsync(ct);
        return new LodgingSettingsDto(dto.Enabled, url, lodging.HasKey);
    }

    /// <summary>Calls the saved address with this server's key and says whether Lodging accepted it.</summary>
    [HttpPost("test")]
    [Authorize(Policy = Policies.Admin)]
    [EnableRateLimiting(RateLimiting.Heavy)]
    public async Task<ActionResult<LodgingTestDto>> Test(CancellationToken ct)
    {
        var problem = await lodging.TestAsync(ct);
        return new LodgingTestDto(problem is null, problem ?? "Connected. Disaster Lodging Management accepts calls from this app.");
    }

    private async Task SetAsync(string key, string value, string description, CancellationToken ct)
    {
        var setting = await db.AppSettings.FirstOrDefaultAsync(s => s.Key == key, ct);
        if (setting is null) db.AppSettings.Add(setting = new AppSetting { Key = key, Description = description });
        setting.Value = value;
    }
}
