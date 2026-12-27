using Microsoft.Extensions.Logging.Abstractions;
using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Tests;

// Scenarios 165 to 167 in docs/test-scenarios.md, with the lines of docs/features/shipper-import-sample.csv.
public class ShipperImportTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        return (db, await db.DisasterResponses.Where(d => d.DrNumber == SeedScenarios.TornadoDr).Select(d => d.Id).SingleAsync());
    }

    private static ShipperImportController Import(ApplicationDbContext db, AppRole role = AppRole.Admin)
    {
        var current = new TestCurrentUser(role, "dr.user@example.org");
        return new ShipperImportController(db, new DrAccessScope(db, current), current);
    }

    private static List<ShipperLineDto> Sample() =>
    [
        new("IMP-BOX-1", "794611112222", "IMP-BOX-1", null, "SHIPPING BOX"),
        new("IMP-BOX-1", null, "IMP-LT-1", "SN-IMP-1", "Dell Latitude E5470"),
        new("IMP-BOX-1", null, null, "SN-IMP-2", "DELL LATITUDE E5470"),
        new("IMP-BOX-1", null, null, null, "PACKING SLIP"),
    ];

    // Scenario 176 in docs/test-scenarios.md.
    [Fact]
    public async Task Scenario_176_a_shipment_exports_a_file_that_the_import_reads()
    {
        var (db, _) = await SeededAsync();
        var current = new TestCurrentUser(AppRole.Admin);
        var shipment = await db.Shipments.Include(s => s.Cases).Where(s => s.Cases.Count > 0).OrderBy(s => s.Id).FirstAsync();
        var shipments = new ShipmentsController(db, new DrAccessScope(db, current), current, NullLogger<ShipmentsController>.Instance);

        var file = Assert.IsType<FileContentResult>(await shipments.ShipperFile(shipment.DisasterResponseId, shipment.Id, default));
        var lines = System.Text.Encoding.UTF8.GetString(file.FileContents).Split("\r\n", StringSplitOptions.RemoveEmptyEntries);

        Assert.Equal("CaseNumber,TrackingNumber,ItemNumber,SerialNumber,Description", lines[0]);
        Assert.True(lines.Length > shipment.Cases.Count);
        // Read into a DR without these numbers, every line is understood with no mapping.
        var other = await db.DisasterResponses.Where(d => d.DrNumber == "301-26").Select(d => d.Id).SingleAsync();
        var parsed = lines.Skip(1).Select(l => l.Split(',')).Select(c => new ShipperLineDto(c[0], c[1], c[2], c[3], c[4])).ToList();
        var preview = (await Import(db).Preview(other, new ShipperPreviewRequest(parsed), default)).Value!;
        Assert.Empty(preview.Unmapped);
    }

    [Fact]
    public async Task Scenario_165_a_shipper_file_becomes_the_cases_to_expect_and_left_out_lines_are_counted()
    {
        var (db, tornado) = await SeededAsync();

        var preview = (await Import(db).Preview(tornado, new ShipperPreviewRequest(Sample()), default)).Value!;

        var box = Assert.Single(preview.Cases);
        Assert.Equal(("IMP-BOX-1", "794611112222"), (box.ItemNumber, box.TrackingNumber));
        Assert.Equal(["IMP-LT-1", "SN-IMP-2"], box.Items!.Select(i => i.ItemNumber));
        Assert.Equal((1, 0, 0), (preview.Skipped, preview.Unmapped.Count, preview.Problems.Count));
    }

    [Fact]
    public async Task Scenario_166_unknown_descriptions_and_bad_lines_are_reported_and_the_center_says_what_they_are()
    {
        var (db, tornado) = await SeededAsync();
        var lines = Sample().Append(new("IMP-BOX-1", null, "IMP-X", null, "MYSTERY")).Append(new("IMP-BOX-2", null, "IMP-LT-9", null, "DELL LATITUDE E5470")).ToList();

        var preview = (await Import(db).Preview(tornado, new ShipperPreviewRequest(lines), default)).Value!;

        Assert.Equal(["MYSTERY"], preview.Unmapped);
        Assert.Contains(preview.Problems, p => p.StartsWith("Case IMP-BOX-2 has no line of its own"));

        Assert.Equal(403, (await Import(db, AppRole.DrUser).SetMapping(tornado, new ImportMappingDto("MYSTERY"), default) as ObjectResult)!.StatusCode);
        Assert.IsType<NoContentResult>(await Import(db, AppRole.Logistics).SetMapping(tornado, new ImportMappingDto("mystery"), default));
        Assert.Empty((await Import(db).Preview(tornado, new ShipperPreviewRequest(lines), default)).Value!.Unmapped);
    }

    [Fact]
    public async Task Scenario_167_a_number_already_in_the_DR_is_reported_and_another_DRs_import_is_hidden()
    {
        var (db, tornado) = await SeededAsync();
        var taken = await db.InventoryItems.Where(i => i.DisasterResponseId == tornado).Select(i => i.ItemNumber).FirstAsync();
        var lines = Sample().Append(new("IMP-BOX-1", null, taken, null, "DELL LATITUDE E5470")).ToList();

        var preview = (await Import(db).Preview(tornado, new ShipperPreviewRequest(lines), default)).Value!;
        Assert.Contains(preview.Problems, p => p == $"{taken} already exists in this Disaster Response.");

        var other = await db.DisasterResponses.Where(d => d.DrNumber == SeedScenarios.WildfireDr).Select(d => d.Id).SingleAsync();
        Assert.IsType<NotFoundResult>((await Import(db, AppRole.DrUser).Preview(other, new ShipperPreviewRequest(Sample()), default)).Result);
    }
}
