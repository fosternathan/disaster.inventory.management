using Dims.Api.Controllers;
using Dims.Application.Documents;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dims.Tests;

// Scenarios 198 to 201, 204 and 205 in docs/test-scenarios.md.
public class CountSheetTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado, int Wildfire, int Closet)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var tornado = await db.DisasterResponses.Where(d => d.DrNumber == SeedScenarios.TornadoDr).Select(d => d.Id).SingleAsync();
        var wildfire = await db.DisasterResponses.Where(d => d.DrNumber == SeedScenarios.WildfireDr).Select(d => d.Id).SingleAsync();
        var closet = await db.Locations.Where(l => l.DisasterResponseId == tornado && l.Code == "CLOSET").Select(l => l.Id).SingleAsync();
        return (db, tornado, wildfire, closet);
    }

    private static CountsController Counts(ApplicationDbContext db, AppRole role = AppRole.DrUser)
    {
        var current = new TestCurrentUser(role, "dr.user@example.org");
        return new CountsController(db, new DrAccessScope(db, current), current, NullLogger<CountsController>.Instance);
    }

    [Fact]
    public async Task Scenario_198_the_sheet_lists_what_is_held_at_the_location_and_nothing_else()
    {
        var (db, tornado, _, closet) = await SeededAsync();
        var here = await db.InventoryItems.Where(i => i.LocationId == closet && i.Status == ItemStatus.InStock && i.IsActive).Select(i => i.ItemNumber).ToListAsync();
        var elsewhere = await db.InventoryItems.Where(i => i.DisasterResponseId == tornado && i.LocationId != closet).Select(i => i.ItemNumber).FirstAsync();

        var file = Assert.IsType<FileContentResult>(await Counts(db).Sheet(tornado, closet, default));
        var text = System.Text.Encoding.Latin1.GetString(file.FileContents);

        Assert.Equal("application/pdf", file.ContentType);
        Assert.NotEmpty(here);
        Assert.All(here, number => Assert.Contains($"({number})", text));
        Assert.DoesNotContain($"({elsewhere})", text);
        Assert.Contains("Found here but not listed", text);
        // One drawn box for each item and for each of the blank lines.
        Assert.Equal(here.Count + 10, text.Split(" re S\n").Length - 1);
        Assert.DoesNotContain("[  ]", text);
        // Scanning the barcodes gives back exactly the numbers a count takes.
        Assert.Equal(here.Order(), ReadBarcodes(text).Order());
    }

    /// <summary>Reads the drawn bars the way a scanner does: each row of bars back into its symbols, and the symbols into text.</summary>
    private static List<string> ReadBarcodes(string pdf) =>
        System.Text.RegularExpressions.Regex.Matches(pdf, @"q 0 0 0 rg ([\d.]+) ([\d.]+) ([\d.]+) 18 re f Q")
            .Select(m => (X: Number(m, 1), Y: m.Groups[2].Value, Width: Number(m, 3), Page: pdf[..m.Index].Split("endstream").Length))
            .GroupBy(bar => (bar.Page, bar.Y))
            .Select(row =>
            {
                var bars = row.OrderBy(bar => bar.X).ToList();
                var widths = string.Concat(bars.SelectMany((bar, i) => i == bars.Count - 1
                    ? [Modules(bar.Width)]
                    : new[] { Modules(bar.Width), Modules(bars[i + 1].X - bar.X - bar.Width) }));
                // Six widths a symbol; the last has seven and is the stop, and the one before it is the check.
                var symbols = Enumerable.Range(0, (widths.Length - 7) / 6).Select(i => Code128.Patterns.ToList().IndexOf(widths.Substring(i * 6, 6))).ToList();
                return new string(symbols.Skip(1).SkipLast(1).Select(value => (char)(value + 32)).ToArray());
            }).ToList();

    private static double Number(System.Text.RegularExpressions.Match match, int group) =>
        double.Parse(match.Groups[group].Value, System.Globalization.CultureInfo.InvariantCulture);

    private static int Modules(double points) => (int)Math.Round(points / 0.8);

    [Fact]
    public async Task Scenario_200_the_sheet_says_which_cases_are_still_sealed()
    {
        var (db, tornado, _, _) = await SeededAsync();
        var sealedCase = await db.InventoryItems.Include(i => i.ItemType)
            .FirstAsync(i => i.DisasterResponseId == tornado && i.IsSealed && i.Status == ItemStatus.InStock && i.LocationId != null);
        var cases = await db.InventoryItems
            .Where(i => i.LocationId == sealedCase.LocationId && i.Status == ItemStatus.InStock && i.IsActive && i.ItemType!.IsCase && i.ItemType.Name != CaseFit.BoxTypeName)
            .Select(i => i.IsSealed).ToListAsync();

        var file = Assert.IsType<FileContentResult>(await Counts(db).Sheet(tornado, sealedCase.LocationId!.Value, default));
        var text = System.Text.Encoding.Latin1.GetString(file.FileContents);

        Assert.Contains(false, cases);
        Assert.Equal(cases.Count(s => s), text.Split("(Yes) Tj").Length - 1);
        Assert.Equal(cases.Count(s => !s), text.Split("(No) Tj").Length - 1);
    }

    private static CountSheetsController Sheets(ApplicationDbContext db, AppRole role) =>
        new(db, new TestCurrentUser(role, "lfc.staff@example.org"));

    private static string Text(IActionResult result) => System.Text.Encoding.Latin1.GetString(Assert.IsType<FileContentResult>(result).FileContents);

    [Theory]
    [InlineData(AppRole.Admin)]
    [InlineData(AppRole.Logistics)]
    public async Task Scenario_204_national_staff_print_a_sheet_for_any_place(AppRole role)
    {
        var (db, _, _, closet) = await SeededAsync();
        var center = await db.Locations.Where(l => l.IsLogisticsCenter && l.DisasterResponseId == null).Select(l => l.Id).FirstAsync();
        var onShelf = await db.InventoryItems.Where(i => i.LocationId == center && i.Status == ItemStatus.InStock && i.IsActive).Select(i => i.ItemNumber).ToListAsync();

        var places = Assert.IsType<List<CountSheetPlaceDto>>((await Sheets(db, role).Places(default)).Value);
        var warehouse = Text(await Sheets(db, role).Sheet(center, default));
        var ofADr = Text(await Sheets(db, role).Sheet(closet, default));

        Assert.Equal(onShelf.Count, places.Single(p => p.Id == center).ItemCount);
        Assert.Null(places.Single(p => p.Id == center).DrNumber);
        Assert.Equal(SeedScenarios.TornadoDr, places.Single(p => p.Id == closet).DrNumber);
        Assert.NotEmpty(onShelf);
        Assert.All(onShelf, number => Assert.Contains($"({number})", warehouse));
        Assert.Contains("Not on a DR", warehouse);
        Assert.Contains("(DR) Tj", warehouse);
        Assert.Contains($"DR {SeedScenarios.TornadoDr}", ofADr);
    }

    [Fact]
    public async Task Scenario_204_a_sheet_for_an_outside_place_lists_what_was_sent_to_it()
    {
        var (db, tornado, _, _) = await SeededAsync();
        var place = new Location { Code = "OUT1", Name = "Outside repair shop" };
        db.Locations.Add(place);
        var item = await db.InventoryItems.FirstAsync(i => i.DisasterResponseId == tornado && i.Status == ItemStatus.InStock && i.ParentCaseId == null);
        await db.SaveChangesAsync();
        (item.Status, item.LocationId) = (ItemStatus.ReturnedToVendor, place.Id);
        await db.SaveChangesAsync();

        Assert.Contains($"({item.ItemNumber})", Text(await Sheets(db, AppRole.Admin).Sheet(place.Id, default)));
    }

    [Theory]
    [InlineData(AppRole.DrUser)]
    [InlineData(AppRole.Viewer)]
    public async Task Scenario_205_others_cannot_print_for_any_place(AppRole role)
    {
        var (db, _, _, closet) = await SeededAsync();

        Assert.Equal(403, Assert.IsType<ObjectResult>(await Sheets(db, role).Sheet(closet, default)).StatusCode);
        Assert.Equal(403, Assert.IsType<ObjectResult>((await Sheets(db, role).Places(default)).Result).StatusCode);
    }

    [Fact]
    public async Task Scenario_199_a_location_of_another_DR_gives_no_sheet()
    {
        var (db, tornado, wildfire, closet) = await SeededAsync();

        Assert.IsType<NotFoundResult>(await Counts(db, AppRole.Admin).Sheet(wildfire, closet, default));
        Assert.IsType<NotFoundResult>(await Counts(db).Sheet(wildfire, closet, default));
        Assert.IsType<FileContentResult>(await Counts(db, AppRole.Viewer).Sheet(tornado, closet, default));
    }
}
