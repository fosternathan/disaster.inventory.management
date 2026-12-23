using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Dims.Infrastructure.Persistence;

/// <summary>
/// Records store the Code of the lookup value they use (payment method, request status, ...). Since admins can add
/// values to those lookups, a code can't be checked against an enum any more — it has to exist in LookupValues.
/// A hidden value is still accepted, so saving an old record that uses it doesn't fail.
/// </summary>
public static class LookupCodeValidation
{
    /// <summary>Returns an error message when <paramref name="code"/> isn't a value of the lookup; null when it is (or is blank and optional).</summary>
    public static async Task<string?> ErrorAsync(IApplicationDbContext db, LookupCategory category, string label, string? code, bool required, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(code)) return required ? $"{label} is required." : null;
        return await db.LookupValues.AnyAsync(l => l.Category == category && l.Code == code, ct) ? null : $"'{code}' is not a valid {label}.";
    }
}
