using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>Cases can hold cases, so "what is in this case" goes all the way down. A visited set keeps bad data from looping.</summary>
public static class CaseTree
{
    /// <summary>
    /// Everything inside these cases, at any depth, each with the case (of those given) it is under. <paramref name="keep"/>
    /// narrows what counts; what is inside something it leaves out is left out too.
    /// </summary>
    public static async Task<List<(InventoryItem Item, int RootId)>> InsideAsync(
        IQueryable<InventoryItem> items, IEnumerable<int> caseIds, CancellationToken ct)
    {
        var rootOf = caseIds.Distinct().ToDictionary(id => id);
        var level = rootOf.Keys.ToList();
        var found = new List<(InventoryItem, int)>();
        while (level.Count > 0)
        {
            var parents = level;
            var children = await items.Where(i => i.ParentCaseId != null && parents.Contains(i.ParentCaseId.Value)).OrderBy(i => i.ItemNumber).ToListAsync(ct);
            level = [];
            foreach (var child in children)
            {
                var parent = child.ParentCaseId;
                if (parent is not { } parentId || !rootOf.TryGetValue(parentId, out var root) || !rootOf.TryAdd(child.Id, root)) continue;
                found.Add((child, root));
                level.Add(child.Id);
            }
        }
        return found;
    }

    /// <summary>The cases around these items: what each is in, what that is in, and so on.</summary>
    public static async Task<List<InventoryItem>> AroundAsync(IQueryable<InventoryItem> items, IEnumerable<int?> parentIds, CancellationToken ct)
    {
        var found = new Dictionary<int, InventoryItem>();
        var level = parentIds.OfType<int>().Distinct().ToList();
        while (level.Count > 0)
        {
            var wanted = level;
            var cases = await items.Where(i => wanted.Contains(i.Id)).ToListAsync(ct);
            level = [];
            foreach (var c in cases)
                if (found.TryAdd(c.Id, c) && c.ParentCaseId is { } next && !found.ContainsKey(next)) level.Add(next);
        }
        return [.. found.Values];
    }
}
