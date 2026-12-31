using Dims.Application.Documents;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>The paper count sheet: what the system holds at a place, with a box to tick, a barcode to scan and room for what is not listed.</summary>
internal static class CountSheet
{
    /// <param name="held">The items to list, already limited to the place and to what the caller may see.</param>
    /// <param name="useSeals">Leaves the Sealed column out when this installation does not use seals.</param>
    /// <param name="showDr">Adds a DR column, for a place that can hold equipment of several.</param>
    public static async Task<byte[]> CreateAsync(IQueryable<InventoryItem> held, string placeName, string about, string printedBy, bool showDr, bool useSeals, CancellationToken ct)
    {
        var items = await held.AsNoTracking()
            .Select(i => new
            {
                i.ItemNumber,
                Dr = i.DisasterResponse!.DrNumber,
                Type = i.ItemType!.Name,
                i.Description,
                i.SerialNumber,
                Case = i.ParentCase != null ? i.ParentCase.ItemNumber : "",
                // A box has no seal to speak of, so only cases say whether theirs is unbroken.
                Sealed = !i.ItemType!.IsCase || i.ItemType.Name == CaseFit.BoxTypeName ? "" : !i.IsSealed ? "No" : i.SealNumber == "" ? "Yes" : "Yes, " + i.SealNumber,
            })
            .ToListAsync(ct);
        showDr = showDr || items.Select(i => i.Dr).Distinct().Count() > 1;

        string[] Row(string found, string item, string dr, string type, string description, string serial, string box, string isSealed, string notes) =>
            [found, item, .. showDr ? [dr] : Array.Empty<string>(), type, description, serial, box, .. useSeals ? [isSealed] : Array.Empty<string>(), notes];

        // Each case is followed by what is packed in it, the way it comes off the shelf.
        var rows = items.OrderBy(i => i.Case.Length > 0 ? i.Case : i.ItemNumber, StringComparer.OrdinalIgnoreCase).ThenBy(i => i.Dr).ThenBy(i => i.Case.Length > 0)
            .ThenBy(i => i.ItemNumber, StringComparer.OrdinalIgnoreCase)
            .Select(i => Row(ReportDocument.CheckBox, i.ItemNumber, i.Dr, i.Type, i.Description, i.SerialNumber, i.Case, i.Sealed, "")).ToList();
        var columns = Row("Found", "Item", "DR", "Type", "Description", "Serial number", "In case", "Sealed", "Notes");
        var blank = Enumerable.Range(0, 10).Select(_ => Row(ReportDocument.CheckBox, "", "", "", "", "", "", "", "")).ToList();
        return ReportDocument.Create($"Count sheet: {placeName}",
            $"{about} Printed {DateTime.UtcNow:yyyy-MM-dd HH:mm} UTC by {printedBy}.",
            "Counted by: ______________________________      Date: ____________________",
            [
                new ReportSection($"Expected here ({rows.Count}): tick each one found", columns, rows, true, BarcodeColumn: 1),
                new ReportSection("Found here but not listed", columns, blank, true),
            ]);
    }
}
