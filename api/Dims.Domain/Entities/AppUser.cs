using Dims.Domain.Common;
using Dims.Domain.Enums;

namespace Dims.Domain.Entities;

/// <summary>
/// A person who may sign in to DIMS, with the role they get. Users are added and managed on the Users page and are the
/// only source of staff roles: a person signs in with Entra ID or with an emailed code, and either way the role comes from here.
/// Email is stored lower-case and is unique.
/// </summary>
public class AppUser : AuditableEntity
{
    public string Email { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    /// <summary>The built-in role, or for someone with an added role the one it works like (kept in step when an Admin changes that).</summary>
    public AppRole Role { get; set; } = AppRole.Viewer;

    /// <summary>The added role they hold, or null for a built-in one.</summary>
    public int? AddedRoleId { get; set; }
    public RoleDefinition? AddedRole { get; set; }

    /// <summary>The role's own name. Needs <see cref="AddedRole"/> loaded.</summary>
    public string RoleName => AddedRole?.Name ?? Role.ToString();

    /// <summary>An inactive user cannot sign in, and their existing sessions stop working immediately.</summary>
    public bool IsActive { get; set; } = true;

    /// <summary>How this person may sign in: an emailed code, Microsoft (Entra ID), or either. A method not allowed here is refused.</summary>
    public SignInMethod SignInMethod { get; set; } = SignInMethod.Email;

    public bool AllowsEmailSignIn => SignInMethod is SignInMethod.Email or SignInMethod.Either;
    public bool AllowsEntraSignIn => SignInMethod is SignInMethod.Entra or SignInMethod.Either;

    public List<UserSession> Sessions { get; set; } = [];
}

/// <summary>A signed-in browser session created after a correct emailed code (or a Test-environment sign-in). Only a hash of the token is stored.</summary>
public class UserSession
{
    public int Id { get; set; }
    public int AppUserId { get; set; }
    public AppUser AppUser { get; set; } = null!;

    /// <summary>SHA-256 (hex) of the bearer token. The token itself is returned once, at sign-in, and never stored.</summary>
    public string TokenHash { get; set; } = string.Empty;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime ExpiresAtUtc { get; set; }
    public DateTime? RevokedAtUtc { get; set; }
}

/// <summary>
/// A one-time code emailed to a user. Only a salted hash is stored. A code is valid for a short time, can be tried a few times,
/// and is used up by a successful sign-in.
/// </summary>
public class EmailSignInCode
{
    public int Id { get; set; }
    public string Email { get; set; } = string.Empty;
    public string CodeSalt { get; set; } = string.Empty;
    public string CodeHash { get; set; } = string.Empty;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime ExpiresAtUtc { get; set; }
    public int Attempts { get; set; }
    public DateTime? ConsumedAtUtc { get; set; }
}
