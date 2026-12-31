using System.Security.Cryptography;
using System.Text;
using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Dims.Infrastructure.Services;

/// <summary>
/// Passwordless sign-in by email: a six-digit code is emailed to an active user and exchanged for a session token.
/// Codes expire quickly, are used once, lock after a few wrong tries, and are throttled per address. Requests for an unknown or
/// inactive address do nothing and look identical to a real one, so the sign-in page cannot be used to find out who has access.
/// Session tokens are random, returned once, and only their SHA-256 hash is stored, so a database copy cannot be replayed.
/// Every request, success and failure is written to the security log.
/// </summary>
public sealed class EmailSignInService(
    IApplicationDbContext db,
    IEmailSender emailSender,
    IConfiguration configuration,
    IHostEnvironment environment,
    ILogger<EmailSignInService> logger,
    SecurityEventLog securityLog)
{
    /// <summary>Prefix on every session token, so the API can tell one from an Entra ID token at a glance.</summary>
    public const string TokenPrefix = "lo_";

    public const int CodeDigits = 6;
    public const int MaxAttempts = 5;
    public static readonly TimeSpan CodeLifetime = TimeSpan.FromMinutes(10);
    public static readonly TimeSpan ResendCooldown = TimeSpan.FromSeconds(60);
    public const int MaxCodesPerHour = 5;
    public const int DefaultSessionHours = 8;

    /// <summary>How long a session lasts when the person asked to stay signed in. The sign-in page names this number of days.</summary>
    public const int RememberedSessionDays = 30;

    public const string SignInSubject = "Your DIMS sign-in code";

    /// <summary>A signed-in session: the token to send back on each request (shown once) and the user it belongs to.</summary>
    public sealed record SignInResult(string Token, DateTime ExpiresAtUtc, AppUser User);

    /// <summary>Lower-cased, trimmed address; null when it is not a plausible email address.</summary>
    public static string? NormalizeEmail(string? email)
    {
        var value = email?.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(value) || value.Length > 320) return null;
        var at = value.IndexOf('@');
        return at > 0 && at < value.Length - 1 && value.IndexOf('@', at + 1) < 0 && !value.Contains(' ') ? value : null;
    }

    /// <summary>
    /// Emails a new code to the address when it belongs to an active user and the throttle allows it. Always returns normally, so
    /// the caller can answer the same way whether or not anything was sent. Each outcome is written to the security log.
    /// </summary>
    public async Task RequestCodeAsync(string email, string? ipAddress = null, CancellationToken ct = default, string? requestOrigin = null)
    {
        var normalized = NormalizeEmail(email);
        if (normalized is null) return;

        var user = await db.AppUsers.AsNoTracking().FirstOrDefaultAsync(u => u.Email == normalized, ct);
        if (user is null || !user.IsActive || !user.AllowsEmailSignIn)
        {
            await securityLog.RecordAsync(SecurityEvents.SignInCodeRequested, SecurityEvents.OutcomeBlocked, normalized,
                normalized, user is null ? "Not a DIMS user"
                    : !user.IsActive ? "The user is inactive" : "This user signs in with Microsoft, not by email", ipAddress, ct);
            return;
        }

        var now = DateTime.UtcNow;
        var recent = await db.EmailSignInCodes.AsNoTracking().Where(c => c.Email == normalized && c.CreatedAtUtc > now.AddHours(-1))
            .Select(c => c.CreatedAtUtc).ToListAsync(ct);
        if (recent.Count >= MaxCodesPerHour || recent.Any(t => t > now - ResendCooldown))
        {
            await securityLog.RecordAsync(SecurityEvents.SignInCodeRequested, SecurityEvents.OutcomeBlocked, normalized,
                normalized, "Throttled: too many codes requested", ipAddress, ct);
            return;
        }

        var code = RandomNumberGenerator.GetInt32(0, (int)Math.Pow(10, CodeDigits)).ToString($"D{CodeDigits}");
        var salt = RandomNumberGenerator.GetBytes(16);
        db.EmailSignInCodes.Add(new EmailSignInCode
        {
            Email = normalized,
            CodeSalt = Convert.ToBase64String(salt),
            CodeHash = HashCode(salt, code),
            CreatedAtUtc = now,
            ExpiresAtUtc = now.Add(CodeLifetime),
        });
        await db.SaveChangesAsync(ct);

        var body = $"Your DIMS sign-in code is {code}.{Environment.NewLine}{Environment.NewLine}" +
                   $"It expires in {(int)CodeLifetime.TotalMinutes} minutes and can be used once. If you did not ask to sign in, " +
                   "you can ignore this email. Never share this code." + SignInLink(requestOrigin);
        try
        {
            await emailSender.SendAsync(await SenderAsync(ct), [normalized], SignInSubject, body, string.Empty, "text/plain", [], ct);
            await securityLog.RecordAsync(SecurityEvents.SignInCodeRequested, SecurityEvents.OutcomeSuccess, normalized, normalized,
                "Code emailed", ipAddress, ct);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Could not email a sign-in code to {Email}.", normalized);
            await securityLog.RecordAsync(SecurityEvents.SignInCodeRequested, SecurityEvents.OutcomeFailure, normalized, normalized,
                "The code could not be emailed", ipAddress, ct);
            // Local development has no mail server by default; the code is then printed to the API console so sign-in still works.
            if (environment.IsDevelopment())
                logger.LogWarning("Development sign-in code for {Email}: {Code} (not emailed; set Email:SmtpHost to send it).", normalized, code);
        }
    }

    /// <summary>
    /// Emails an invitation to a newly added user: what access they have and how to sign in. No code is included; the person
    /// requests one from the sign-in page. Returns false when the email could not be sent (the user is still added).
    /// </summary>
    public async Task<bool> SendInvitationAsync(AppUser user, CancellationToken ct = default, string? requestOrigin = null)
    {
        var how = user.SignInMethod switch
        {
            SignInMethod.Entra => "To sign in, open the Disaster Inventory Management System sign-in page and choose Sign in with Microsoft, " +
                                  "using this work account.",
            SignInMethod.Either => "To sign in, open the Disaster Inventory Management System sign-in page and choose Sign in with Microsoft, " +
                                   "or choose Email and enter this address; a six-digit code will be emailed to you to complete sign-in.",
            _ => "To sign in, open the Disaster Inventory Management System sign-in page, choose Email, and enter this address. " +
                 "A six-digit code will be emailed to you to complete sign-in.",
        };
        var body = $"Hello {user.DisplayName},{Environment.NewLine}{Environment.NewLine}" +
                   $"You have been given access to the Disaster Inventory Management System with the {user.RoleName} role.{Environment.NewLine}{Environment.NewLine}" +
                   $"{how}{SignInLink(requestOrigin)}{Environment.NewLine}{Environment.NewLine}" +
                   $"Regards,{Environment.NewLine}DIMS Team";
        try
        {
            await emailSender.SendAsync(await SenderAsync(ct), [user.Email], "You have been given access to the Disaster Inventory Management System", body, string.Empty, "text/plain", [], ct);
            return true;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Could not send the invitation email to {Email}.", user.Email);
            return false;
        }
    }

    /// <summary>
    /// Checks a code and, when it is right, consumes it and starts a session. Returns null for a wrong, expired, used or
    /// over-tried code, and for an inactive user. With <paramref name="rememberMe"/> the session lasts longer. Each outcome is written to the security log.
    /// </summary>
    public async Task<SignInResult?> SignInWithCodeAsync(string email, string code, string? ipAddress = null, CancellationToken ct = default, bool rememberMe = false)
    {
        var normalized = NormalizeEmail(email);
        var submitted = code?.Trim();
        if (normalized is null || submitted is null || submitted.Length != CodeDigits || !submitted.All(char.IsAsciiDigit))
        {
            await securityLog.RecordAsync(SecurityEvents.SignInFailed, SecurityEvents.OutcomeFailure, normalized, normalized,
                "Malformed email or code", ipAddress, ct);
            return null;
        }

        // Checking a code is serialized per address, so parallel guesses cannot all read the same attempt count and slip past the
        // limit. (The API runs as a single replica; a scale-out would need a database-level guard instead.)
        var gate = AttemptGates.GetOrAdd(normalized, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        try
        {
            return await CheckCodeAsync(normalized, submitted, ipAddress, rememberMe, ct);
        }
        finally
        {
            gate.Release();
            if (gate.CurrentCount == 1 && AttemptGates.Count > 1000) AttemptGates.TryRemove(normalized, out _);
        }
    }

    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, SemaphoreSlim> AttemptGates = new();

    private async Task<SignInResult?> CheckCodeAsync(string normalized, string submitted, string? ipAddress, bool rememberMe, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var pending = await db.EmailSignInCodes
            .Where(c => c.Email == normalized && c.ConsumedAtUtc == null && c.ExpiresAtUtc > now && c.Attempts < MaxAttempts)
            .OrderByDescending(c => c.Id).FirstOrDefaultAsync(ct);
        if (pending is null)
        {
            await securityLog.RecordAsync(SecurityEvents.SignInFailed, SecurityEvents.OutcomeFailure, normalized, normalized,
                "No valid code: expired, used, or too many wrong tries", ipAddress, ct);
            return null;
        }

        pending.Attempts++;
        var expected = Encoding.ASCII.GetBytes(pending.CodeHash);
        var actual = Encoding.ASCII.GetBytes(HashCode(Convert.FromBase64String(pending.CodeSalt), submitted));
        if (!CryptographicOperations.FixedTimeEquals(actual, expected))
        {
            await db.SaveChangesAsync(ct);
            await securityLog.RecordAsync(SecurityEvents.SignInFailed, SecurityEvents.OutcomeFailure, normalized, normalized,
                $"Wrong code (attempt {pending.Attempts} of {MaxAttempts})", ipAddress, ct);
            return null;
        }

        pending.ConsumedAtUtc = now;
        var user = await db.AppUsers.Include(u => u.AddedRole).FirstOrDefaultAsync(u => u.Email == normalized && u.IsActive, ct);
        if (user is null || !user.AllowsEmailSignIn)
        {
            await db.SaveChangesAsync(ct);
            await securityLog.RecordAsync(SecurityEvents.SignInFailed, SecurityEvents.OutcomeBlocked, normalized, normalized,
                user is null ? "The user is inactive or was removed" : "This user signs in with Microsoft, not by email", ipAddress, ct);
            return null;
        }

        var result = await StartSessionAsync(user, ct, rememberMe);
        await securityLog.RecordAsync(SecurityEvents.SignInSucceeded, SecurityEvents.OutcomeSuccess, normalized, normalized,
            $"Session started as {user.RoleName}{(rememberMe ? $", kept for {RememberedSessionDays} days" : string.Empty)}", ipAddress, ct);
        return result;
    }

    /// <summary>Starts a session for a user (the emailed-code sign-in, and the Test-environment sign-in helper).</summary>
    public async Task<SignInResult> StartSessionAsync(AppUser user, CancellationToken ct = default, bool rememberMe = false)
    {
        var now = DateTime.UtcNow;
        var random = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        var token = TokenPrefix + random;
        var expires = rememberMe ? now.AddDays(RememberedSessionDays) : now.AddHours(SessionHours());
        db.UserSessions.Add(new UserSession
        {
            AppUserId = user.Id,
            TokenHash = HashToken(token),
            CreatedAtUtc = now,
            ExpiresAtUtc = expires,
        });
        await db.SaveChangesAsync(ct);
        return new SignInResult(token, expires, user);
    }

    /// <summary>Ends the session a token belongs to. An unknown or already-ended token does nothing.</summary>
    public async Task SignOutAsync(string token, string? ipAddress = null, CancellationToken ct = default)
    {
        var hash = HashToken(token);
        var session = await db.UserSessions.Include(s => s.AppUser).FirstOrDefaultAsync(s => s.TokenHash == hash && s.RevokedAtUtc == null, ct);
        if (session is null) return;
        session.RevokedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        await securityLog.RecordAsync(SecurityEvents.SignedOut, SecurityEvents.OutcomeSuccess, session.AppUser.Email, session.AppUser.Email,
            null, ipAddress, ct);
    }

    /// <summary>
    /// The address of the web app, so an email can say where to sign in. The browser's own origin is used only when it is one of the
    /// configured allowed origins (so a forged header cannot put another site in an email); otherwise Web:BaseUrl, then the first
    /// allowed origin. Null when none is configured.
    /// </summary>
    public string? WebBaseUrl(string? requestOrigin = null)
    {
        var allowed = configuration.GetSection("Cors:AllowedOrigins").GetChildren().Select(c => c.Value ?? string.Empty).ToArray();
        var origin = requestOrigin?.Trim().TrimEnd('/');
        if (!string.IsNullOrEmpty(origin) && allowed.Any(a => string.Equals(a.TrimEnd('/'), origin, StringComparison.OrdinalIgnoreCase)))
            return origin;
        var configured = configuration["Web:BaseUrl"]?.Trim().TrimEnd('/');
        if (!string.IsNullOrEmpty(configured)) return configured;
        return allowed.FirstOrDefault(a => !string.IsNullOrWhiteSpace(a))?.Trim().TrimEnd('/');
    }

    private string SignInLink(string? requestOrigin) =>
        WebBaseUrl(requestOrigin) is { } url ? $"{Environment.NewLine}{Environment.NewLine}Sign in at: {url}" : string.Empty;

    /// <summary>SHA-256 of a session token, as stored in UserSessions.TokenHash (64 lower-case hex characters).</summary>
    public static string HashToken(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token))).ToLowerInvariant();

    /// <summary>How long a session lasts when the person did not ask to stay signed in, from Auth:SessionHours (default 8).</summary>
    public int SessionHours() =>
        int.TryParse(configuration["Auth:SessionHours"], out var hours) ? Math.Max(1, hours) : DefaultSessionHours;

    private static string HashCode(byte[] salt, string code) =>
        Convert.ToBase64String(HMACSHA256.HashData(salt, Encoding.UTF8.GetBytes(code)));

    private Task<string> SenderAsync(CancellationToken ct) => EmailFrom.AddressAsync(db.AppSettings, configuration, ct);
}
