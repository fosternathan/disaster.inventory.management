using Dims.Infrastructure.Services;
using Dims.Domain.Enums;
using Dims.Api.Auth;
using Microsoft.AspNetCore.Authorization;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Application.Validation;
using Dims.Application.Mapping;
using Dims.Domain.Entities;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dims.Api.Controllers;

/// <summary>
/// Disaster Responses. Everyone signed in lists and opens the DRs they are assigned to (an Administrator sees all); only an
/// Administrator creates, edits, deletes or assigns users. Legacy: the `DR Information` form.
/// </summary>
[ApiController]
[Route("api/disaster-responses")]
public class DisasterResponsesController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;
    private readonly IDrAccessScope _scope;
    private readonly ILogger<DisasterResponsesController> _logger;
    private readonly SecurityEventLog? _securityLog;

    // The logger is optional so unit tests can construct the controller without one; DI always supplies it.
    public DisasterResponsesController(IApplicationDbContext db, ICurrentUserService currentUser, IDrAccessScope scope, ILogger<DisasterResponsesController>? logger = null, SecurityEventLog? securityLog = null)
    {
        _db = db;
        _currentUser = currentUser;
        _scope = scope;
        _logger = logger ?? NullLogger<DisasterResponsesController>.Instance;
        _securityLog = securityLog;
    }

    [HttpGet]
    [AllowDrUser]
    [ETag]
    public async Task<ActionResult<List<DisasterResponseDto>>> GetAll(CancellationToken ct)
    {
        var query = _db.DisasterResponses.Include(d => d.Users).AsNoTracking();
        if (!_scope.SeesAll)
        {
            var assigned = await _scope.AssignedDrIdsAsync(ct);
            query = query.Where(d => assigned.Contains(d.Id));
        }
        var items = await query.OrderBy(d => d.DrNumber).ToListAsync(ct);
        return items.Select(d => d.ToDto()).ToList();
    }

    [HttpGet("{id:int}")]
    [AllowDrUser]
    public async Task<ActionResult<DisasterResponseDto>> GetById(int id, CancellationToken ct)
    {
        // A DR the user is not assigned to answers 404, the same as one that does not exist, so ids cannot be probed.
        if (!await _scope.CanAccessAsync(id, ct)) return NotFound();
        var item = await _db.DisasterResponses.Include(d => d.Users).AsNoTracking().FirstOrDefaultAsync(d => d.Id == id, ct);
        return item is null ? NotFound() : item.ToDto();
    }

    [HttpPost]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<DisasterResponseDto>> Create(UpsertDisasterResponseDto dto, CancellationToken ct)
    {
        var validationError = Validate(dto);
        if (validationError is not null) return BadRequest(validationError);
        if (await IsDuplicateAsync(dto, excludeId: null, ct)) return Conflict(DuplicateMessage(dto));

        var entity = new DisasterResponse();
        Apply(entity, dto);

        _db.DisasterResponses.Add(entity);
        await _db.SaveChangesAsync(ct);
        _logger.LogInformation("Disaster Response {DisasterResponseId} ({DrNumber}) created by {User}.", entity.Id, entity.DrNumber, _currentUser.UserName);

        return CreatedAtAction(nameof(GetById), new { id = entity.Id }, entity.ToDto());
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<DisasterResponseDto>> Update(int id, UpsertDisasterResponseDto dto, CancellationToken ct)
    {
        var validationError = Validate(dto);
        if (validationError is not null) return BadRequest(validationError);

        var entity = await _db.DisasterResponses.Include(d => d.Users).FirstOrDefaultAsync(d => d.Id == id, ct);
        if (entity is null) return NotFound();
        if (await IsDuplicateAsync(dto, excludeId: id, ct)) return Conflict(DuplicateMessage(dto));

        if (!ConcurrencyTokens.TryApply(_db, entity, dto.RowVersion)) return BadRequest("The row version is not valid.");

        Apply(entity, dto);

        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(ConcurrencyTokens.ConflictMessage);
        }
        _logger.LogInformation("Disaster Response {DisasterResponseId} ({DrNumber}) updated by {User}.", id, entity.DrNumber, _currentUser.UserName);
        return entity.ToDto();
    }

    /// <summary>What the signed-in user may do on this Disaster Response, so the screens can hide what is not theirs.</summary>
    [HttpGet("{id:int}/access")]
    [AllowDrUser]
    public async Task<ActionResult<DrAccessDto>> GetAccess(int id, CancellationToken ct)
    {
        if (!await _scope.CanAccessAsync(id, ct) || !await _db.DisasterResponses.AnyAsync(d => d.Id == id, ct)) return NotFound();
        var lead = await _scope.IsLeadAsync(id, ct);
        return new DrAccessDto(
            await _scope.HasAsync(id, DrPermission.Inventory, ct), await _scope.HasAsync(id, DrPermission.Shipping, ct),
            await _scope.HasAsync(id, DrPermission.Receiving, ct), await _scope.HasAsync(id, DrPermission.Issuing, ct),
            lead, _currentUser.IsAdmin || lead);
    }

    /// <summary>The people on this Disaster Response with their permissions. An Admin, or the DR Lead of this DR.</summary>
    [HttpGet("{id:int}/users")]
    [AllowDrUser]
    public async Task<ActionResult<DisasterResponseUsersDto>> GetUsers(int id, CancellationToken ct)
    {
        if (!await _db.DisasterResponses.AnyAsync(d => d.Id == id, ct)) return NotFound();
        if (await CanManageUsersAsync(id, ct) is { } refusal) return refusal;
        var members = await _db.DisasterResponseUsers.AsNoTracking().Where(u => u.DisasterResponseId == id)
            .OrderBy(u => u.UserEmail).Select(u => new DrMemberDto(u.UserEmail, u.IsLead, u.CanInventory, u.CanShip, u.CanReceive, u.CanIssue,
                _db.AppUsers.Where(a => a.Email == u.UserEmail).Select(a => a.DisplayName).FirstOrDefault() ?? "")).ToListAsync(ct);
        return new DisasterResponseUsersDto(members);
    }

    /// <summary>
    /// Replaces the people on this Disaster Response and their permissions. An Admin, or the DR Lead of this DR. A Lead cannot remove
    /// themselves or take away their own lead, so a DR is never left without one by its own Lead; an Admin can.
    /// </summary>
    [HttpPut("{id:int}/users")]
    [AllowDrUser]
    [Authorize(Policy = Policies.CanEditEquipment)] // the Admin or Lead check is in the action: it depends on the DR
    public async Task<ActionResult<DisasterResponseUsersDto>> SetUsers(int id, SetDisasterResponseUsersDto dto, CancellationToken ct)
    {
        var entity = await _db.DisasterResponses.Include(d => d.Users).FirstOrDefaultAsync(d => d.Id == id, ct);
        if (entity is null) return NotFound();
        if (await CanManageUsersAsync(id, ct) is { } refusal) return refusal;

        var wanted = (dto.Members ?? []).Select(m => m with { Email = m.Email?.Trim().ToLowerInvariant() ?? string.Empty })
            .Where(m => m.Email.Length > 0).GroupBy(m => m.Email).Select(g => g.First()).ToList();
        if (wanted.Any(m => m.Email.Length > 256 || !m.Email.Contains('@'))) return BadRequest("Each user must be a valid email address.");

        if (!_currentUser.IsAdmin)
        {
            var me = _currentUser.UserName.Trim().ToLowerInvariant();
            if (!wanted.Any(m => m.Email == me && m.IsLead)) return BadRequest("You are the DR Lead: you cannot remove yourself or take away your own lead. Ask an Admin.");
        }

        _db.DisasterResponseUsers.RemoveRange(entity.Users.Where(u => wanted.All(m => m.Email != u.UserEmail)));
        foreach (var m in wanted)
        {
            var member = entity.Users.FirstOrDefault(u => u.UserEmail == m.Email);
            if (member is null) entity.Users.Add(member = new DisasterResponseUser { UserEmail = m.Email });
            member.IsLead = m.IsLead;
            member.CanInventory = m.CanInventory;
            member.CanShip = m.CanShip;
            member.CanReceive = m.CanReceive;
            member.CanIssue = m.CanIssue;
        }

        // An Admin naming someone who has no account yet creates one, so they can sign in. A DR Lead cannot create accounts.
        var emails = wanted.Select(m => m.Email).ToList();
        var names = await _db.AppUsers.Where(u => emails.Contains(u.Email)).ToDictionaryAsync(u => u.Email, u => u.DisplayName, ct);
        var created = new List<AppUser>();
        if (_currentUser.IsAdmin)
        {
            foreach (var m in wanted.Where(m => !names.ContainsKey(m.Email) && !string.IsNullOrWhiteSpace(m.Name)))
            {
                var name = m.Name!.Trim();
                if (name.Length > 200) return BadRequest("Enter a name of up to 200 characters.");
                created.Add(new AppUser { Email = m.Email, DisplayName = name, Role = AppRole.DrUser, IsActive = true, SignInMethod = SignInMethod.Email });
                names[m.Email] = name;
            }
            _db.AppUsers.AddRange(created);
        }

        var already = (await _db.DisasterResponseUsers.AsNoTracking().Where(u => u.DisasterResponseId == id).Select(u => u.UserEmail).ToListAsync(ct)).ToHashSet();
        await DrStaff.EnsureAsync(_db, id, wanted.ToDictionary(m => m.Email, m => names.GetValueOrDefault(m.Email) ?? m.Name?.Trim() ?? ""),
            wanted.Select(m => m.Email).Where(e => !already.Contains(e)).ToList(), ct);

        await _db.SaveChangesAsync(ct);
        foreach (var user in created.Where(_ => _securityLog is not null))
            await _securityLog!.RecordAsync(SecurityEvents.UserAdded, SecurityEvents.OutcomeSuccess, user.Email, _currentUser.UserName,
                $"Added as DrUser from the Disaster Response {id} user list", HttpContext?.Connection.RemoteIpAddress?.ToString(), ct);
        _logger.LogInformation("Disaster Response {DisasterResponseId} users set to {Count} by {User}.", id, wanted.Count, _currentUser.UserName);
        return new DisasterResponseUsersDto(wanted.OrderBy(m => m.Email).Select(m => new DrMemberDto(m.Email, m.IsLead, m.CanInventory, m.CanShip, m.CanReceive, m.CanIssue, names.GetValueOrDefault(m.Email) ?? "")).ToList());
    }

    /// <summary>Null when the signed-in user is an Admin or this DR's Lead; otherwise the refusal (404 for a DR they cannot reach).</summary>
    private async Task<ActionResult?> CanManageUsersAsync(int id, CancellationToken ct)
    {
        if (_currentUser.IsAdmin) return null;
        if (!await _scope.CanAccessAsync(id, ct)) return NotFound();
        return await _scope.IsLeadAsync(id, ct) ? null : StatusCode(StatusCodes.Status403Forbidden, "Only an Admin or the DR Lead can manage this Disaster Response's users.");
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var entity = await _db.DisasterResponses.FindAsync([id], ct);
        if (entity is null) return NotFound();

        // A DR that holds equipment records is never deleted: close it instead. (The foreign keys refuse it too; this gives the reason.)
        var hasRecords = await _db.InventoryItems.AnyAsync(i => i.DisasterResponseId == id, ct)
            || await _db.Locations.AnyAsync(l => l.DisasterResponseId == id, ct)
            || await _db.Shipments.AnyAsync(x => x.DisasterResponseId == id || x.FromDisasterResponseId == id, ct)
            || await _db.Staff.AnyAsync(x => x.DisasterResponseId == id, ct)
            || await _db.Hotels.AnyAsync(x => x.DisasterResponseId == id, ct)
            || await _db.Vehicles.AnyAsync(x => x.DisasterResponseId == id, ct)
            || await _db.SitReps.AnyAsync(x => x.DisasterResponseId == id, ct)
            || await _db.Vendors.AnyAsync(x => x.DisasterResponseId == id, ct);
        if (hasRecords)
        {
            _logger.LogWarning("Delete of Disaster Response {DisasterResponseId} refused: it has equipment records.", id);
            return Conflict("Cannot delete a Disaster Response that has locations, equipment, shipments, staff, hotels, vehicles or SitReps. Close it instead.");
        }

        _db.DisasterResponses.Remove(entity);
        await _db.SaveChangesAsync(ct);
        _logger.LogInformation("Disaster Response {DisasterResponseId} ({DrNumber}) deleted by {User}.", id, entity.DrNumber, _currentUser.UserName);
        return NoContent();
    }

    private static void Apply(DisasterResponse entity, UpsertDisasterResponseDto dto)
    {
        entity.DrNumber = dto.DrNumber.Trim();
        entity.Name = dto.Name.Trim();
        entity.Status = dto.Status;
        entity.StartDate = dto.StartDate;
        entity.CloseDate = dto.CloseDate;
        entity.MailingAddress = dto.MailingAddress?.Trim() ?? string.Empty;
        entity.MailingCity = dto.MailingCity?.Trim() ?? string.Empty;
        entity.MailingState = dto.MailingState?.Trim().ToUpperInvariant() ?? string.Empty;
        entity.MailingZip = dto.MailingZip?.Trim() ?? string.Empty;
        entity.LocationAddress = dto.LocationAddress?.Trim() ?? string.Empty;
        entity.LocationAddress2 = dto.LocationAddress2?.Trim() ?? string.Empty;
        entity.LocationCity = dto.LocationCity?.Trim() ?? string.Empty;
        entity.LocationState = dto.LocationState?.Trim().ToUpperInvariant() ?? string.Empty;
        entity.LocationZip = dto.LocationZip?.Trim() ?? string.Empty;
        entity.IncomingFax = dto.IncomingFax?.Trim() ?? string.Empty;
        // Left out means unchanged.
        if (dto.Email is not null) entity.Email = dto.Email.Trim().ToLowerInvariant();
        entity.NoRestock = dto.NoRestock ?? entity.NoRestock;
        entity.RestockStopDays = dto.RestockStopDays ?? entity.RestockStopDays;
        if (dto.SitRepEmails is not null) entity.SitRepEmails = string.Join(", ", UpsertDisasterResponseValidator.SitRepAddresses(dto.SitRepEmails));
    }

    private Task<bool> IsDuplicateAsync(UpsertDisasterResponseDto dto, int? excludeId, CancellationToken ct)
    {
        var number = dto.DrNumber.Trim();
        return _db.DisasterResponses.AnyAsync(d => d.DrNumber == number && (excludeId == null || d.Id != excludeId), ct);
    }

    private static string DuplicateMessage(UpsertDisasterResponseDto dto) => $"A Disaster Response with DR Number {dto.DrNumber.Trim()} already exists.";

    private static readonly UpsertDisasterResponseValidator Validator = new();

    private static string? Validate(UpsertDisasterResponseDto dto) =>
        Validator.Validate(dto) is { IsValid: false } result ? result.Errors[0].ErrorMessage : null;
}
