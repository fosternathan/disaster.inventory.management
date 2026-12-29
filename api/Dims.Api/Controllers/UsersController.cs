using Microsoft.AspNetCore.Authorization;
using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// The people who may sign in to the Disaster Inventory Management System and the role each one gets. Every endpoint requires the Admin role. The email address
/// is fixed once a user is added (delete and re-add to change it); the role and active flag can change at any time and apply on the
/// user's next request. Every change is written to the security log.
/// </summary>
[ApiController]
[Route("api/users")]
public class UsersController(IApplicationDbContext db, ICurrentUserService currentUser, SecurityEventLog securityLog, IConfiguration configuration) : ControllerBase
{
    public record UserDto(int Id, string Email, string DisplayName, string Role, bool IsActive, DateTime? LastSignInUtc, DateTime ModifiedAtUtc, string SignInMethod, string DisasterResponses = "");

    /// <summary>A new user. With <c>SendInvitation</c> an invitation email is sent after the user is added; a failed send does not undo the add.</summary>
    // No validation attributes on these records: the runtime rejects attributes on some record parameters, so the fields are
    // checked by ValidUserFields and NormalizeEmail instead.
    public record CreateUserDto(string? Email, string? DisplayName, string? Role, bool IsActive = true, bool SendInvitation = false, string? SignInMethod = null);

    public record CreatedUserDto(UserDto User, bool? InvitationSent);

    public record UpdateUserDto(string? DisplayName, string? Role, bool IsActive, string? SignInMethod = null);

    private const string UnknownRoleMessage = "Choose a role from the Roles tab.";

    [HttpGet]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<UserDto>>> GetAll(CancellationToken ct)
    {
        var users = await db.AppUsers.AsNoTracking().Include(u => u.AddedRole).OrderBy(u => u.Email).ToListAsync(ct);
        // The last sign-in is the newest session that user started (sessions are not audited, so this avoids an audit entry per sign-in).
        var lastSignIn = await db.UserSessions.AsNoTracking().GroupBy(s => s.AppUserId)
            .Select(g => new { UserId = g.Key, Last = g.Max(s => s.CreatedAtUtc) }).ToDictionaryAsync(x => x.UserId, x => x.Last, ct);
        var onDrs = (await db.DisasterResponseUsers.AsNoTracking().Select(m => new { m.UserEmail, m.DisasterResponse!.DrNumber }).ToListAsync(ct))
            .ToLookup(m => m.UserEmail, m => m.DrNumber, StringComparer.OrdinalIgnoreCase);
        return users.Select(u => ToDto(u, lastSignIn.TryGetValue(u.Id, out var last) ? last : null)
            with
        { DisasterResponses = string.Join(", ", onDrs[u.Email].Order()) }).ToList();
    }

    [HttpPost]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<CreatedUserDto>> Create(CreateUserDto dto, [FromServices] EmailSignInService signIn, CancellationToken ct)
    {
        var email = EmailSignInService.NormalizeEmail(dto.Email);
        if (email is null) return BadRequest("Enter a valid email address.");
        if (ValidUserFields(dto.DisplayName, dto.Role) is { } problem) return BadRequest(problem);
        if (await FindRoleAsync(dto.Role, ct) is not var (role, added)) return BadRequest(UnknownRoleMessage);
        if (await db.AppUsers.AnyAsync(u => u.Email == email, ct)) return Conflict($"{email} already has access.");
        if (!TryParseMethod(dto.SignInMethod, SignInMethod.Email, out var method)) return BadRequest(UnknownMethodMessage);
        if (method != SignInMethod.Email && !EntraAvailable) return BadRequest(EntraUnavailableMessage);

        var user = new AppUser { Email = email, DisplayName = dto.DisplayName!.Trim(), Role = role, AddedRole = added, IsActive = dto.IsActive, SignInMethod = method };
        db.AppUsers.Add(user);
        await db.SaveChangesAsync(ct);
        await securityLog.RecordAsync(SecurityEvents.UserAdded, SecurityEvents.OutcomeSuccess, email, currentUser.UserName,
            $"Added as {user.RoleName}, {(user.IsActive ? "active" : "inactive")}, sign-in {method}", ClientIp(), ct);

        // Only an active user can sign in, so an invitation is only worth sending for an active one.
        bool? invited = null;
        if (dto.SendInvitation && user.IsActive)
        {
            invited = await signIn.SendInvitationAsync(user, ct, HttpContext?.Request.Headers.Origin.ToString());
            await securityLog.RecordAsync(SecurityEvents.InvitationSent, invited.Value ? SecurityEvents.OutcomeSuccess : SecurityEvents.OutcomeFailure,
                email, currentUser.UserName, invited.Value ? "Invitation emailed" : "Invitation could not be emailed", ClientIp(), ct);
        }
        return StatusCode(StatusCodes.Status201Created, new CreatedUserDto(ToDto(user, null), invited));
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<UserDto>> Update(int id, UpdateUserDto dto, CancellationToken ct)
    {
        var user = await db.AppUsers.Include(u => u.AddedRole).FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null) return NotFound();
        if (ValidUserFields(dto.DisplayName, dto.Role) is { } problem) return BadRequest(problem);
        if (await FindRoleAsync(dto.Role, ct) is not var (role, added)) return BadRequest(UnknownRoleMessage);

        // Omitted means unchanged. Moving a user onto Microsoft needs Entra ID; keeping what they already have is always allowed.
        if (!TryParseMethod(dto.SignInMethod, user.SignInMethod, out var method)) return BadRequest(UnknownMethodMessage);
        if (method != user.SignInMethod && method != SignInMethod.Email && !EntraAvailable) return BadRequest(EntraUnavailableMessage);

        var losesAdmin = user.Role == AppRole.Admin && user.IsActive && (role != AppRole.Admin || !dto.IsActive);
        if (losesAdmin && await AdminRemovalBlockedAsync(user, ct) is { } blocked) return Conflict(blocked);

        var before = $"{user.RoleName}, {(user.IsActive ? "active" : "inactive")}, name \"{user.DisplayName}\", sign-in {user.SignInMethod}";
        user.DisplayName = dto.DisplayName!.Trim();
        user.Role = role;
        user.AddedRoleId = added?.Id;
        user.AddedRole = added;
        user.IsActive = dto.IsActive;
        user.SignInMethod = method;
        await db.SaveChangesAsync(ct);

        var after = $"{user.RoleName}, {(user.IsActive ? "active" : "inactive")}, name \"{user.DisplayName}\", sign-in {user.SignInMethod}";
        var roleChanged = before.Split(',')[0] != after.Split(',')[0];
        await securityLog.RecordAsync(roleChanged ? SecurityEvents.RoleChanged : SecurityEvents.UserUpdated, SecurityEvents.OutcomeSuccess,
            user.Email, currentUser.UserName, $"{before} -> {after}", ClientIp(), ct);
        return ToDto(user, null);
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var user = await db.AppUsers.Include(u => u.AddedRole).FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null) return NotFound();

        if (user.Role == AppRole.Admin && user.IsActive && await AdminRemovalBlockedAsync(user, ct) is { } blocked) return Conflict(blocked);

        var email = user.Email;
        var description = $"{user.RoleName}, {(user.IsActive ? "active" : "inactive")}";
        db.AppUsers.Remove(user);
        await db.SaveChangesAsync(ct);
        await securityLog.RecordAsync(SecurityEvents.UserRemoved, SecurityEvents.OutcomeSuccess, email, currentUser.UserName,
            $"Removed (was {description})", ClientIp(), ct);
        return NoContent();
    }

    /// <summary>Why this administrator cannot lose access right now, or null when it can. Stops an admin locking everyone out.</summary>
    private async Task<string?> AdminRemovalBlockedAsync(AppUser user, CancellationToken ct)
    {
        if (string.Equals(user.Email, currentUser.UserName, StringComparison.OrdinalIgnoreCase))
        {
            await securityLog.RecordAsync(SecurityEvents.UserUpdated, SecurityEvents.OutcomeBlocked, user.Email, currentUser.UserName,
                "Blocked: an administrator tried to remove their own access", ClientIp(), ct);
            return "You cannot remove your own administrator access. Ask another administrator to do it.";
        }

        var otherActiveAdmins = await db.AppUsers.CountAsync(u => u.Role == AppRole.Admin && u.IsActive && u.Id != user.Id, ct);
        if (otherActiveAdmins > 0) return null;

        await securityLog.RecordAsync(SecurityEvents.UserUpdated, SecurityEvents.OutcomeBlocked, user.Email, currentUser.UserName,
            "Blocked: this is the last active administrator", ClientIp(), ct);
        return "At least one active administrator is required.";
    }

    /// <summary>The name and role checks shared by create and update. Returns the message to send back, or null when valid.</summary>
    private static string? ValidUserFields(string? displayName, string? role)
    {
        if (string.IsNullOrWhiteSpace(displayName) || displayName.Trim().Length > 200) return "Enter a name of up to 200 characters.";
        if (string.IsNullOrWhiteSpace(role)) return UnknownRoleMessage;
        return null;
    }

    private string? ClientIp() => HttpContext?.Connection.RemoteIpAddress?.ToString();

    private const string UnknownMethodMessage = "Choose how this user signs in: Email, Entra or Either.";
    private const string EntraUnavailableMessage = "Microsoft (Entra ID) sign-in is not available in this environment. Choose Email.";

    /// <summary>Whether Microsoft sign-in is set up here. Without it a user cannot be given the Entra or Either method.</summary>
    private bool EntraAvailable => EntraAuth.IsConfigured(configuration);

    /// <summary>A blank value gives <paramref name="fallback"/>; anything else must be a known method.</summary>
    private static bool TryParseMethod(string? value, SignInMethod fallback, out SignInMethod method)
    {
        if (string.IsNullOrWhiteSpace(value)) { method = fallback; return true; }
        return Enum.TryParse(value.Trim(), ignoreCase: true, out method) && Enum.IsDefined(method);
    }

    /// <summary>A role by name: an added role with the built-in one it works like, or a built-in role on its own. Null when there is none.</summary>
    private async Task<(AppRole Role, RoleDefinition? Added)?> FindRoleAsync(string? value, CancellationToken ct)
    {
        var name = value?.Trim() ?? string.Empty;
        if (await db.RoleDefinitions.FirstOrDefaultAsync(r => !r.IsBuiltIn && r.Name == name, ct) is { } added) return (added.WorksLike, added);
        return Enum.TryParse<AppRole>(name, ignoreCase: true, out var role) && Enum.IsDefined(role) ? (role, null) : null;
    }

    private static UserDto ToDto(AppUser u, DateTime? lastSignIn) =>
        new(u.Id, u.Email, u.DisplayName, u.RoleName, u.IsActive, lastSignIn, u.ModifiedAtUtc, u.SignInMethod.ToString());
}
