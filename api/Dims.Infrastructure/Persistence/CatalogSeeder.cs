using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Dims.Infrastructure.Persistence;

/// <summary>
/// Creates the equipment catalog (item groups, containers, item types and their valid cases) from <see cref="CatalogDefaults"/>.
/// Runs at startup in every environment, like the lookups: the catalog is reference data, not test data. Never touches an existing row.
/// </summary>
public static class CatalogSeeder
{
    public static async Task EnsureDefaultsAsync(ApplicationDbContext db, CancellationToken ct = default)
    {
        // Without regard to case, as the database compares them: an admin may have added a category back as "laptops".
        var groups = await db.ItemGroups.ToDictionaryAsync(g => g.Name, StringComparer.OrdinalIgnoreCase, ct);
        // At the end of the order an admin has set; a new database starts in order of name.
        var last = groups.Values.Select(g => g.SortOrder).DefaultIfEmpty().Max();
        foreach (var (name, dashboard, sitrep) in CatalogDefaults.ItemGroups.Where(g => !groups.ContainsKey(g.Name)).OrderBy(g => g.Name))
        {
            var group = new ItemGroup { Name = name, ShowOnDashboard = dashboard, ShowOnSitrep = sitrep, SortOrder = last += 10 };
            db.ItemGroups.Add(group);
            groups[name] = group;
        }

        var containers = await db.Containers.ToDictionaryAsync(c => c.Name, ct);
        foreach (var (name, length, width, depth) in CatalogDefaults.Containers.Where(c => !containers.ContainsKey(c.Name)))
        {
            var container = new Container { Name = name, Length = length, Width = width, Depth = depth };
            db.Containers.Add(container);
            containers[name] = container;
        }

        var types = await db.ItemTypes.ToDictionaryAsync(t => t.Name, ct);
        foreach (var d in CatalogDefaults.ItemTypes.Where(t => !types.ContainsKey(t.Name)))
        {
            // A case type starts with the size of its container.
            var container = d is { IsCase: true, Container: not null } ? containers[d.Container] : null;
            var type = new ItemType
            {
                Name = d.Name,
                Description = d.Description,
                IsCase = d.IsCase,
                Prefix = d.Prefix,
                NameRequiredForIssue = d.NameRequiredForIssue,
                Orphanable = CatalogDefaults.OrphanableTypes.Contains(d.Name),
                ItemGroup = groups[d.Group],
                Container = d.Container is null ? null : containers[d.Container],
                LengthInches = (decimal?)container?.Length,
                WidthInches = (decimal?)container?.Width,
                HeightInches = (decimal?)container?.Depth,
            };
            // A new type must be findable, so it brings back its category if an admin had removed that.
            type.ItemGroup.IsActive = true;
            db.ItemTypes.Add(type);
            types[d.Name] = type;
        }

        // Valid cases link two types, so they are added once every type exists (new types are not saved yet; EF resolves the links).
        var existingPairs = (await db.ItemTypeValidCases.Select(v => new { Item = v.ItemType!.Name, Case = v.CaseItemType!.Name }).ToListAsync(ct))
            .Select(v => (v.Item, v.Case)).ToHashSet();
        foreach (var (item, caseType) in CatalogDefaults.ValidCases.Where(v => !existingPairs.Contains((v.ItemType, v.CaseType))))
        {
            if (!types.TryGetValue(item, out var itemType) || !types.TryGetValue(caseType, out var caseItemType) || itemType.ValidCasesCustomized) continue;
            db.ItemTypeValidCases.Add(new ItemTypeValidCase { ItemType = itemType, CaseItemType = caseItemType });
        }

        await db.SaveChangesAsync(ct);
    }
}
