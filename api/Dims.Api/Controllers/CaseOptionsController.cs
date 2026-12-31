using System.Text.Json;
using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Cases;
using Dims.Domain.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>Whether cases have seals, and how cases look on the Inventory list. Everyone signed in can read it; only an Admin can change it.</summary>
[ApiController]
[Route("api/case-options")]
public class CaseOptionsController(IApplicationDbContext db) : ControllerBase
{
    [HttpGet]
    [AllowDrUser]
    public async Task<ActionResult<CaseOptions>> Get(CancellationToken ct) => await CaseOptions.ReadAsync(db, ct);

    [HttpPut]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<CaseOptions>> Save(CaseOptions dto, CancellationToken ct)
    {
        if (dto.Problem() is { } problem) return BadRequest(problem);
        var setting = await db.AppSettings.FirstOrDefaultAsync(s => s.Key == AppSettingKeys.CaseOptions, ct);
        if (setting is null)
            db.AppSettings.Add(setting = new AppSetting { Key = AppSettingKeys.CaseOptions, Description = "Seals, and how cases look on the Inventory list (managed on the Settings page)." });
        setting.Value = JsonSerializer.Serialize(dto);
        await db.SaveChangesAsync(ct);
        return dto;
    }
}
