namespace Dims.Domain.Entities;

/// <summary>
/// One security event: a sign-in attempt, a session that started or ended, a user added, changed or removed, a role change, or a
/// request refused for lack of access. Admins read these on the Logs page. Entries are never edited or deleted by the app.
/// </summary>
public class SecurityLogEntry
{
    public int Id { get; set; }
    public DateTime OccurredAtUtc { get; set; }

    /// <summary>What happened, from <see cref="SecurityEvents"/> (for example SignInFailed).</summary>
    public string EventType { get; set; } = string.Empty;

    /// <summary>Success, Failure or Blocked.</summary>
    public string Outcome { get; set; } = string.Empty;

    /// <summary>The person the event is about (for a sign-in, the address that tried), when known.</summary>
    public string? SubjectEmail { get; set; }

    /// <summary>Who did it: the signed-in admin for a change, the address for a sign-in, or "unknown" when nobody is signed in.</summary>
    public string? Actor { get; set; }

    public string? IpAddress { get; set; }

    /// <summary>A short description of the detail, for example the role change or the reason a sign-in was refused.</summary>
    public string? Detail { get; set; }
}

/// <summary>The event type names written to the security log.</summary>
public static class SecurityEvents
{
    public const string SignInCodeRequested = "SignInCodeRequested";
    public const string SignInSucceeded = "SignInSucceeded";
    public const string SignInFailed = "SignInFailed";
    public const string SignedOut = "SignedOut";
    public const string TestSignIn = "TestSignIn";
    public const string UserAdded = "UserAdded";
    public const string UserUpdated = "UserUpdated";
    public const string UserRemoved = "UserRemoved";
    public const string RoleChanged = "RoleChanged";
    public const string InvitationSent = "InvitationSent";
    public const string AccessDenied = "AccessDenied";
    public const string Unauthorized = "Unauthorized";
    public const string ItemRestored = "ItemRestored";
    public const string RoleCreated = "RoleCreated";
    public const string RoleUpdated = "RoleUpdated";
    public const string RoleDeleted = "RoleDeleted";

    public const string OutcomeSuccess = "Success";
    public const string OutcomeFailure = "Failure";
    public const string OutcomeBlocked = "Blocked";
}
