using Dims.Api.Auth;
using Microsoft.AspNetCore.Authorization;
using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// Roles and what each may do on each screen. Admin only. The Administrator role is protected: it cannot be changed or deleted.
/// The other built-in roles keep their names but their access and description can be changed, and they can be deleted once nobody
/// holds them. Added roles can be renamed, changed and deleted (when nobody holds them). Every change is written to the security log.
/// </summary>
[ApiController]
[Route("api/roles")]
public class RolesController(IApplicationDbContext db, ICurrentUserService currentUser, SecurityEventLog securityLog) : ControllerBase
{
    public record RoleDto(int Id, string Name, string Description, bool IsBuiltIn, bool IsProtected, int PeopleCount,
        IReadOnlyDictionary<string, string> Access, bool WarehouseAccess = false, bool DrOnly = false, string WorksLike = "");

    public record ScreenDto(string Key, string Name);

    /// <summary>Name, description, access and, for an added role, the built-in role it works like. A null field is left as it is; a null access map leaves every screen as it is.</summary>
    public record SaveRoleDto(string? Name, string? Description, Dictionary<string, string>? Access, bool? WarehouseAccess = null, bool? DrOnly = null, string? WorksLike = null);

    private const int MaxNameLength = 50;
    private const int MaxDescriptionLength = 500;

    [HttpGet]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<RoleDto>>> GetAll(CancellationToken ct)
    {
        var roles = await db.RoleDefinitions.AsNoTracking().Include(r => r.ScreenAccess).OrderBy(r => r.Name).ToListAsync(ct);
        return roles.Select(r => ToDto(r)).ToList();
    }

    [HttpGet("screens")]
    [Authorize(Policy = Policies.Admin)]
    public ActionResult<List<ScreenDto>> GetScreens()
    {
        return Screens.All.Select(s => new ScreenDto(s.Key, s.Name)).ToList();
    }

    [HttpPost]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<RoleDto>> Create(SaveRoleDto dto, CancellationToken ct)
    {
        var name = (dto.Name ?? string.Empty).Trim();
        if (NameProblem(name) is { } nameProblem) return BadRequest(nameProblem);
        if (DescriptionProblem(dto.Description) is { } descriptionProblem) return BadRequest(descriptionProblem);
        if (AccessProblem(dto.Access) is { } accessProblem) return BadRequest(accessProblem);
        if (dto.WarehouseAccess == true) return BadRequest(WarehouseOnlyLogisticsMessage);
        if (WorksLikeProblem(dto.WorksLike) is { } worksLikeProblem) return BadRequest(worksLikeProblem);
        var worksLike = dto.WorksLike is null ? AppRole.Viewer : Enum.Parse<AppRole>(dto.WorksLike);
        if (DrOnlyProblem(worksLike, dto.DrOnly) is { } drOnlyProblem) return BadRequest(drOnlyProblem);
        if (await db.RoleDefinitions.AnyAsync(r => r.Name.ToLower() == name.ToLower(), ct)) return Conflict($"A role named {name} already exists.");

        var role = new RoleDefinition { Name = name, Description = (dto.Description ?? string.Empty).Trim(), IsBuiltIn = false, WorksLike = worksLike, DrOnly = worksLike == AppRole.DrUser || dto.DrOnly == true };
        foreach (var screen in Screens.All)
            role.ScreenAccess.Add(new RoleScreenAccess
            {
                ScreenKey = screen.Key,
                Access = dto.Access is not null && dto.Access.TryGetValue(screen.Key, out var level) ? level : AccessLevels.None,
            });
        db.RoleDefinitions.Add(role);
        await db.SaveChangesAsync(ct);

        await securityLog.RecordAsync(SecurityEvents.RoleCreated, SecurityEvents.OutcomeSuccess, null, currentUser.UserName,
            $"Created role {Describe(role)}", ClientIp(), ct);
        return StatusCode(StatusCodes.Status201Created, ToDto(role));
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<RoleDto>> Update(int id, SaveRoleDto dto, CancellationToken ct)
    {
        var role = await db.RoleDefinitions.Include(r => r.ScreenAccess).FirstOrDefaultAsync(r => r.Id == id, ct);
        if (role is null) return NotFound();
        if (IsAdministrator(role)) return Conflict(AdministratorProtectedMessage);

        var name = dto.Name?.Trim();
        if (role.IsBuiltIn && name is not null && !string.Equals(name, role.Name, StringComparison.Ordinal))
            return BadRequest("The built-in roles keep their names. Change the description and access instead.");
        if (!role.IsBuiltIn && name is not null)
        {
            if (NameProblem(name) is { } nameProblem) return BadRequest(nameProblem);
            if (await db.RoleDefinitions.AnyAsync(r => r.Id != id && r.Name.ToLower() == name.ToLower(), ct))
                return Conflict($"A role named {name} already exists.");
        }
        if (DescriptionProblem(dto.Description) is { } descriptionProblem) return BadRequest(descriptionProblem);
        if (AccessProblem(dto.Access) is { } accessProblem) return BadRequest(accessProblem);

        if (dto.WarehouseAccess == true && role.Name != BuiltInRoles.Logistics) return BadRequest(WarehouseOnlyLogisticsMessage);

        if (role.IsBuiltIn && dto.WorksLike is not null && dto.WorksLike != role.Name) return BadRequest("A built-in role works like itself.");
        if (!role.IsBuiltIn && WorksLikeProblem(dto.WorksLike) is { } worksLikeProblem) return BadRequest(worksLikeProblem);
        var worksLike = role.IsBuiltIn || dto.WorksLike is null ? role.WorksLike : Enum.Parse<AppRole>(dto.WorksLike);
        if (DrOnlyProblem(worksLike, dto.DrOnly) is { } drOnlyProblem) return BadRequest(drOnlyProblem);

        var before = Describe(role);
        if (!role.IsBuiltIn && name is not null) role.Name = name;
        if (dto.Description is not null) role.Description = dto.Description.Trim();
        if (dto.WarehouseAccess is { } warehouse) role.WarehouseAccess = warehouse;
        role.DrOnly = worksLike == AppRole.DrUser || (worksLike != AppRole.Logistics && (dto.DrOnly ?? role.DrOnly));
        if (worksLike != role.WorksLike)
        {
            role.WorksLike = worksLike;
            // The people in it carry the built-in role that every check reads.
            foreach (var person in await db.AppUsers.Where(u => u.AddedRoleId == id).ToListAsync(ct)) person.Role = worksLike;
        }
        if (dto.Access is not null)
        {
            // Change the existing rows rather than replacing them, so the unique (role, screen) index is never briefly duplicated.
            foreach (var screen in Screens.All)
            {
                var row = role.ScreenAccess.FirstOrDefault(a => a.ScreenKey == screen.Key);
                var level = dto.Access.TryGetValue(screen.Key, out var value) ? value : AccessLevels.None;
                if (row is null) role.ScreenAccess.Add(new RoleScreenAccess { ScreenKey = screen.Key, Access = level });
                else row.Access = level;
            }
        }
        await db.SaveChangesAsync(ct);

        await securityLog.RecordAsync(SecurityEvents.RoleUpdated, SecurityEvents.OutcomeSuccess, null, currentUser.UserName,
            $"{before} -> {Describe(role)}", ClientIp(), ct);
        return ToDto(role);
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var role = await db.RoleDefinitions.FirstOrDefaultAsync(r => r.Id == id, ct);
        if (role is null) return NotFound();
        if (IsAdministrator(role)) return Conflict(AdministratorProtectedMessage);

        var people = await Holding(role).CountAsync(ct);
        if (people > 0) return Conflict($"{people} {(people == 1 ? "person has" : "people have")} the {role.Name} role. Give them another role before deleting it.");

        db.RoleDefinitions.Remove(role);
        await db.SaveChangesAsync(ct);
        await securityLog.RecordAsync(SecurityEvents.RoleDeleted, SecurityEvents.OutcomeSuccess, null, currentUser.UserName,
            $"Deleted role {role.Name}", ClientIp(), ct);
        return NoContent();
    }

    public const string AdministratorProtectedMessage = "The Administrator role cannot be changed or deleted.";

    public const string WarehouseOnlyLogisticsMessage = "Warehouse access can only be switched on for the Logistics Fulfillment role (Administrators always have it).";

    private static bool IsAdministrator(RoleDefinition role) => role.Name == BuiltInRoles.Admin;

    /// <summary>The people in a role. Someone in an added role is not in the built-in role it works like.</summary>
    private IQueryable<AppUser> Holding(RoleDefinition role) => role.IsBuiltIn
        ? db.AppUsers.Where(u => u.AddedRoleId == null && u.Role == role.WorksLike)
        : db.AppUsers.Where(u => u.AddedRoleId == role.Id);

    /// <summary>An added role works like any built-in role but Administrator.</summary>
    private static string? WorksLikeProblem(string? worksLike) =>
        worksLike is null || (worksLike != BuiltInRoles.Admin && BuiltInRoles.All.Contains(worksLike)) ? null : "Choose the role it works like: FullAccess, Viewer, DrUser or Logistics.";

    private static string? DrOnlyProblem(AppRole worksLike, bool? drOnly) => (worksLike, drOnly) switch
    {
        (AppRole.Logistics, true) => "Logistics Fulfillment works every Disaster Response, so it cannot be DR only.",
        (AppRole.DrUser, false) => "The DR User role is always DR only.",
        _ => null,
    };

    private static string? NameProblem(string name)
    {
        if (name.Length < 2 || name.Length > MaxNameLength) return $"Enter a role name of 2 to {MaxNameLength} characters.";
        if (BuiltInRoles.IsBuiltIn(name)) return $"{name} is the name of a built-in role. Choose another name.";
        return null;
    }

    private static string? DescriptionProblem(string? description) =>
        description is not null && description.Trim().Length > MaxDescriptionLength ? $"The description can be up to {MaxDescriptionLength} characters." : null;

    private static string? AccessProblem(Dictionary<string, string>? access)
    {
        if (access is null) return null;
        foreach (var (key, level) in access)
        {
            if (!Screens.IsKnown(key)) return $"Unknown screen: {key}.";
            if (!AccessLevels.IsValid(level)) return $"Access is None, or any of View, Add, Edit and Delete including View (got {level}).";
        }
        return null;
    }

    private static string Describe(RoleDefinition role) =>
        $"{role.Name} [" + string.Join(", ", Screens.All.Select(s => $"{s.Key}={role.ScreenAccess.FirstOrDefault(a => a.ScreenKey == s.Key)?.Access ?? AccessLevels.None}")) + $", warehouse={role.WarehouseAccess}, drOnly={role.DrOnly}, worksLike={role.WorksLike}]";

    private RoleDto ToDto(RoleDefinition role)
    {
        var people = Holding(role).Count();
        var access = Screens.All.ToDictionary(s => s.Key,
            s => role.ScreenAccess.FirstOrDefault(a => a.ScreenKey == s.Key)?.Access ?? AccessLevels.None);
        return new RoleDto(role.Id, role.Name, role.Description, role.IsBuiltIn, IsAdministrator(role), people, access, IsAdministrator(role) || role.WarehouseAccess, role.DrOnly || role.WorksLike == AppRole.DrUser, role.WorksLike.ToString());
    }

    private string? ClientIp() => HttpContext?.Connection.RemoteIpAddress?.ToString();
}
