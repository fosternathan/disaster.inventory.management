using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>Adding a user to a Disaster Response also puts them on its staff, matched by email.</summary>
public static class DrStaff
{
    /// <summary>
    /// Adds a staff record for each of these people who has none on the DR, and brings back one who had departed and is being added
    /// again (<paramref name="added"/>). Nobody is removed from staff when they lose access: the record is their history.
    /// </summary>
    public static async Task EnsureAsync(IApplicationDbContext db, int drId, IReadOnlyDictionary<string, string> namesByEmail, IReadOnlyCollection<string> added, CancellationToken ct)
    {
        var emails = namesByEmail.Keys.ToList();
        var existing = (await db.Staff.Where(s => s.DisasterResponseId == drId && emails.Contains(s.Email)).ToListAsync(ct))
            .ToLookup(s => s.Email, StringComparer.OrdinalIgnoreCase);
        foreach (var (email, name) in namesByEmail)
        {
            var records = existing[email].ToList();
            if (records.Count == 0)
            {
                var (first, last) = Split(name.Length > 0 ? name : email.Split('@')[0]);
                db.Staff.Add(new Staff { DisasterResponseId = drId, FirstName = first, LastName = last, Email = email, ArrivedOn = DateOnly.FromDateTime(DateTime.UtcNow) });
            }
            else if (added.Contains(email) && records.All(r => !r.IsActive))
            {
                records[^1].IsActive = true;
                records[^1].DepartedOn = null;
            }
        }
    }

    private static (string First, string Last) Split(string name)
    {
        var parts = name.Trim().Split(' ', 2, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var first = parts.Length > 0 ? parts[0] : "";
        var last = parts.Length > 1 ? parts[1] : "";
        return (first.Length > 100 ? first[..100] : first, last.Length > 100 ? last[..100] : last);
    }
}
