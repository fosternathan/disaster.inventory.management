using Dims.Application.Abstractions;
using Microsoft.EntityFrameworkCore;

namespace Dims.Infrastructure.Persistence;

/// <summary>
/// Optimistic concurrency for rows with a RowVersion column. The API sends the row's version to the browser as base64
/// (see the DTO mapping); the browser sends it back with its edit, and this makes the save conditional on the row still
/// having that version.
/// </summary>
public static class ConcurrencyTokens
{
    public const string ConflictMessage = "Someone else changed this record while you were editing it. Close it, reopen it to see their changes, and try again.";

    /// <summary>
    /// Makes the next save fail with <see cref="DbUpdateConcurrencyException"/> if the row changed since the caller read it.
    /// A missing token (an older client) skips the check; returns false only when the token is not valid base64.
    /// </summary>
    public static bool TryApply(IApplicationDbContext db, object entity, string? token)
    {
        if (string.IsNullOrWhiteSpace(token)) return true;
        try
        {
            db.Entry(entity).Property("RowVersion").OriginalValue = Convert.FromBase64String(token);
            return true;
        }
        catch (FormatException)
        {
            return false;
        }
    }
}
