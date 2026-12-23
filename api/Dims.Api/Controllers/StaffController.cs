using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Application.Validation;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// The people of one Disaster Response that equipment can be issued to. Only what issuing needs: the staffing screens manage the
/// full record. Legacy: `Personnel`.
/// </summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/staff")]
public class StaffController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser, ILogger<StaffController> logger)
    : DrScopedController(db, scope)
{
    private static readonly CreateStaffValidator Validator = new();

    /// <summary>People still on the response (legacy: the staff picker leaves out those who have checked out).</summary>
    [HttpGet]
    public async Task<ActionResult<List<StaffDto>>> GetAll(int drId, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        return await Db.Staff.AsNoTracking().Where(s => s.DisasterResponseId == drId && s.IsActive)
            .OrderBy(s => s.LastName).ThenBy(s => s.FirstName)
            .Select(s => new StaffDto(s.Id, s.FirstName, s.LastName, s.MemberNumber, s.Email, s.Phone, s.FunctionalGroupCode, s.PositionCode)).ToListAsync(ct);
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<StaffDto>> Create(int drId, CreateStaffDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, DrPermission.Issuing, ct) is { } lacking) return lacking;
        if (FirstError(Validator, dto) is { } error) return BadRequest(error);
        var number = Clean(dto.MemberNumber);
        if (number.Length > 0 && await Db.Staff.AnyAsync(s => s.DisasterResponseId == drId && s.MemberNumber == number && s.IsActive, ct))
            return Conflict($"Member number {number} is already on this Disaster Response.");

        var person = new Staff
        {
            DisasterResponseId = drId,
            FirstName = Clean(dto.FirstName),
            LastName = Clean(dto.LastName),
            MemberNumber = number,
            Email = Clean(dto.Email),
            Phone = Clean(dto.Phone),
            FunctionalGroupCode = Clean(dto.GroupCode),
            PositionCode = Clean(dto.PositionCode),
        };
        Db.Staff.Add(person);
        await Db.SaveChangesAsync(ct);
        logger.LogInformation("Staff member {StaffId} added to DR {DisasterResponseId} by {User}.", person.Id, drId, currentUser.UserName);
        return new StaffDto(person.Id, person.FirstName, person.LastName, person.MemberNumber, person.Email, person.Phone,
            person.FunctionalGroupCode, person.PositionCode);
    }
}
