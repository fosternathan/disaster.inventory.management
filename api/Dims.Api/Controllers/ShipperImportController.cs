using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

public record ShipperLineDto(string? CaseNumber = null, string? TrackingNumber = null, string? ItemNumber = null, string? SerialNumber = null, string? Description = null);

public record ShipperPreviewRequest(List<ShipperLineDto>? Lines);

public record ShipperPreviewDto(List<ExpectedCaseDto> Cases, List<string> Unmapped, int Skipped, List<string> Problems);

public record ImportMappingDto(string? Description, int? ItemTypeId = null);

/// <summary>
/// Turns a shipper's file into the cases a DR should expect. Nothing is created here: the screen shows the preview and then
/// creates the shipment like any expected one. What a description means is kept as data. Legacy: `DSMC Import`.
/// </summary>
[ApiController]
[Route("api/disaster-responses/{drId:int}/shipper-import")]
public class ShipperImportController(IApplicationDbContext db, IDrAccessScope scope, ICurrentUserService currentUser) : DrScopedController(db, scope)
{
    public const int MaxLines = 2000;

    [HttpPost("preview")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<ActionResult<ShipperPreviewDto>> Preview(int drId, ShipperPreviewRequest request, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (await LackingAsync(drId, DrPermission.Shipping, ct) is { } lacking) return lacking;
        var lines = request.Lines ?? [];
        if (lines.Count == 0) return BadRequest("The file has no lines.");
        if (lines.Count > MaxLines) return BadRequest($"A file can have at most {MaxLines} lines.");

        var mappings = (await Db.ImportMappings.AsNoTracking().Include(m => m.ItemType).ToListAsync(ct))
            .ToDictionary(m => m.Description, StringComparer.OrdinalIgnoreCase);
        // A file this app wrote names the item type itself, which needs no mapping.
        var byName = (await Db.ItemTypes.AsNoTracking().Where(t => t.IsActive).ToListAsync(ct)).ToDictionary(t => t.Name, StringComparer.OrdinalIgnoreCase);
        var unmapped = new SortedSet<string>(StringComparer.OrdinalIgnoreCase);
        var problems = new List<string>();
        var skipped = 0;
        var mapped = new List<(int Line, string Case, string Tracking, string Number, string Serial, ItemType Type)>();
        for (var i = 0; i < lines.Count; i++)
        {
            var line = lines[i];
            var (description, caseNumber, serial) = (Clean(line.Description), Clean(line.CaseNumber), Clean(line.SerialNumber));
            // An item the shipper did not number is known by its serial number.
            var number = Clean(line.ItemNumber) is { Length: > 0 } given ? given : serial;
            var at = i + 2; // the header is line 1
            ItemType? type = null;
            if (mappings.TryGetValue(description, out var mapping))
            {
                if (mapping.ItemType is null) { skipped++; continue; }
                type = mapping.ItemType;
            }
            else if (!byName.TryGetValue(description, out type))
            {
                if (description.Length == 0) problems.Add($"Line {at} has no description.");
                else unmapped.Add(description);
                continue;
            }
            if (caseNumber.Length == 0) problems.Add($"Line {at} has no case number.");
            else if (number.Length == 0) problems.Add($"Line {at} has no item or serial number.");
            else mapped.Add((at, caseNumber, Clean(line.TrackingNumber), number, serial, type));
        }

        var cases = new List<ExpectedCaseDto>();
        foreach (var group in mapped.GroupBy(m => m.Case, StringComparer.OrdinalIgnoreCase))
        {
            // The case's own line is the one numbered like the case and mapped to a case type.
            var own = group.FirstOrDefault(m => m.Type.IsCase && string.Equals(m.Number, group.Key, StringComparison.OrdinalIgnoreCase));
            if (own.Type is null) { problems.Add($"Case {group.Key} has no line of its own (a case type, numbered {group.Key})."); continue; }
            var items = group.Where(m => m.Line != own.Line).Select(m => new ExpectedItemDto(m.Number, m.Type.Id, m.Serial)).ToList();
            if (items.Count == 0) { problems.Add($"Case {group.Key} has nothing in it."); continue; }
            cases.Add(new ExpectedCaseDto(own.Number, own.Type.Id, group.Select(m => m.Tracking).FirstOrDefault(t => t.Length > 0), null, items));
        }

        var numbers = cases.Select(c => c.ItemNumber).Concat(cases.SelectMany(c => c.Items!).Select(i => i.ItemNumber)).ToList();
        foreach (var repeated in numbers.GroupBy(n => n, StringComparer.OrdinalIgnoreCase).Where(g => g.Count() > 1))
            problems.Add($"{repeated.Key} is listed more than once.");
        var taken = await Db.InventoryItems.AsNoTracking().Where(i => i.DisasterResponseId == drId && numbers.Contains(i.ItemNumber))
            .Select(i => i.ItemNumber).ToListAsync(ct);
        problems.AddRange(taken.Select(n => $"{n} already exists in this Disaster Response."));
        return new ShipperPreviewDto(cases, unmapped.ToList(), skipped, problems);
    }

    /// <summary>Says what a description means, for this and every later file. The center's staff only: it applies to all DRs.</summary>
    [HttpPut("mappings")]
    [Authorize(Policy = Policies.CanEditEquipment)]
    public async Task<IActionResult> SetMapping(int drId, ImportMappingDto dto, CancellationToken ct)
    {
        if (!await CanUseDrAsync(drId, ct)) return NotFound();
        if (!ShippingRules.CanSendFromLogisticsCenter(currentUser.EquipmentRole))
            return StatusCode(StatusCodes.Status403Forbidden, "Only Logistics Fulfillment staff, Full Access or an Admin can say what a description means.");
        var description = Clean(dto.Description);
        if (description.Length is 0 or > 200) return BadRequest("Enter a description of up to 200 characters.");
        if (dto.ItemTypeId is { } typeId && !await Db.ItemTypes.AnyAsync(t => t.Id == typeId && t.IsActive, ct)) return BadRequest("Choose an active item type.");
        var mapping = await Db.ImportMappings.FirstOrDefaultAsync(m => m.Description == description, ct);
        if (mapping is null) Db.ImportMappings.Add(mapping = new ImportMapping { Description = description });
        mapping.ItemTypeId = dto.ItemTypeId;
        await Db.SaveChangesAsync(ct);
        return NoContent();
    }
}
