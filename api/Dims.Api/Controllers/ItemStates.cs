using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>What the record of an item said from one save until the next.</summary>
public record ItemState(DateTime AtUtc, string By, int DrId, int? LocationId, ItemStatus Status, bool NationalControl, bool IsActive, string Maintenance);

/// <summary>A time the item spent at a place, on a Disaster Response, or with a problem. <paramref name="Ended"/> is null while it lasts.</summary>
public record ItemStay(ItemState Began, ItemState? Ended);

/// <summary>
/// Replays the audit log of one item, so its histories go back to when it was first recorded, whichever screen made each change.
/// </summary>
public static class ItemStates
{
    public static async Task<List<ItemState>> ReadAsync(IApplicationDbContext db, int id, CancellationToken ct)
    {
        var item = await db.InventoryItems.AsNoTracking().FirstAsync(i => i.Id == id, ct);
        var entries = await db.AuditLog.AsNoTracking().Where(a => a.EntityName == nameof(InventoryItem) && a.EntityId == id)
            .OrderBy(a => a.Id).ToListAsync(ct);

        // What a field said first: what was recorded with the item, else what its first change replaced, else what it still says.
        string? First(string field, string? current) => entries.FirstOrDefault(e => e.FieldName == field) is not { } first ? current
            : first.ChangeType == nameof(EntityState.Added) ? first.NewValue : first.OldValue;

        var state = new ItemState(item.CreatedAtUtc, item.CreatedBy,
            Number(First(nameof(InventoryItem.DisasterResponseId), $"{item.DisasterResponseId}")) ?? item.DisasterResponseId,
            Number(First(nameof(InventoryItem.LocationId), $"{item.LocationId}")),
            Status(First(nameof(InventoryItem.Status), $"{item.Status}")),
            Flag(First(nameof(InventoryItem.NationalControl), $"{item.NationalControl}")),
            Flag(First(nameof(InventoryItem.IsActive), $"{item.IsActive}")),
            First(nameof(InventoryItem.MaintenanceNote), item.MaintenanceNote) ?? "");
        var states = new List<ItemState> { state };
        foreach (var save in entries.Where(e => e.ChangeType == nameof(EntityState.Modified)).GroupBy(e => new { e.ChangedAtUtc, e.ChangedBy }))
        {
            state = state with { AtUtc = save.Key.ChangedAtUtc, By = save.Key.ChangedBy };
            foreach (var e in save)
                state = e.FieldName switch
                {
                    nameof(InventoryItem.DisasterResponseId) => state with { DrId = Number(e.NewValue) ?? state.DrId },
                    nameof(InventoryItem.LocationId) => state with { LocationId = Number(e.NewValue) },
                    nameof(InventoryItem.Status) => state with { Status = Status(e.NewValue) },
                    nameof(InventoryItem.NationalControl) => state with { NationalControl = Flag(e.NewValue) },
                    nameof(InventoryItem.IsActive) => state with { IsActive = Flag(e.NewValue) },
                    nameof(InventoryItem.MaintenanceNote) => state with { Maintenance = e.NewValue ?? "" },
                    _ => state,
                };
            states.Add(state);
        }
        return states;
    }

    /// <summary>Each time it was put at a location, oldest first.</summary>
    public static List<ItemStay> Places(List<ItemState> states) => Stays(states, states.Select(s => s.LocationId).ToList());

    /// <summary>
    /// Each time it was on a Disaster Response, oldest first. Its record keeps the old Disaster Response after a warehouse or an
    /// outside place has it, so being there, being under national control or being retired ends the stay.
    /// </summary>
    public static List<ItemStay> Drs(List<ItemState> states, IReadOnlySet<int> warehouses)
    {
        var on = new List<int?>();
        for (var i = 0; i < states.Count; i++) on.Add(IsOn(i) ? states[i].DrId : null);
        return Stays(states, on);

        bool IsOn(int i)
        {
            var s = states[i];
            if (!s.IsActive || s.NationalControl || s.Status == ItemStatus.ReturnedToVendor) return false;
            if (s.LocationId is { } place) return !warehouses.Contains(place);
            // At no location (issued, on its way or missing): where it was before says whose it is.
            if (i == 0 || states[i - 1].DrId != s.DrId) return true;
            if (on[i - 1] is not null) return true;
            // From a warehouse it is on its way to a Disaster Response, unless it lands in another warehouse.
            return s.Status == ItemStatus.InTransit
                && !(states.Skip(i).FirstOrDefault(n => n.Status != ItemStatus.InTransit)?.LocationId is { } landed && warehouses.Contains(landed));
        }
    }

    /// <summary>
    /// Problems typed while packing or opening a case, oldest first. They are kept only on the item itself, so <paramref name="notes"/>,
    /// the item's maintenance notes, are left out here. A note written later hides the problem without ending it.
    /// </summary>
    public static List<ItemStay> TypedProblems(List<ItemState> states, List<ItemNote> notes)
    {
        var problems = new List<ItemStay>();
        ItemState? open = null;
        for (var i = 0; i < states.Count; i++)
        {
            var s = states[i];
            if (s.Maintenance == (i == 0 ? "" : states[i - 1].Maintenance)) continue;
            var note = notes.FirstOrDefault(n => n.Text == s.Maintenance && n.CreatedAtUtc <= s.AtUtc && (n.ResolvedAtUtc is null || n.ResolvedAtUtc > s.AtUtc));
            // A typed problem that was marked fixed got a note dated exactly when it was typed, and it did replace the one before it.
            if (open is not null && note is not null && note.CreatedAtUtc > open.AtUtc && note.CreatedAtUtc != s.AtUtc) continue;
            if (open is not null) problems.Add(new(open, s));
            open = s.Maintenance.Length > 0 && note is null ? s : null;
        }
        if (open is not null) problems.Add(new(open, null));
        return problems;
    }

    /// <summary>The runs of the same key. A null key is not a stay.</summary>
    private static List<ItemStay> Stays(List<ItemState> states, List<int?> keys)
    {
        var stays = new List<ItemStay>();
        for (var i = 0; i < states.Count; i++)
        {
            if (keys[i] is null || (i > 0 && keys[i - 1] == keys[i])) continue;
            var end = i + 1;
            while (end < states.Count && keys[end] == keys[i]) end++;
            stays.Add(new(states[i], end < states.Count ? states[end] : null));
        }
        return stays;
    }

    private static int? Number(string? value) => int.TryParse(value, out var n) ? n : null;
    private static bool Flag(string? value) => bool.TryParse(value, out var flag) && flag;
    private static ItemStatus Status(string? value) => Enum.TryParse<ItemStatus>(value, out var status) ? status : ItemStatus.InStock;
}
