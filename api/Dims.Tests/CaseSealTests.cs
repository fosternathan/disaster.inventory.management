using Dims.Api.Controllers;
using Dims.Application.Cases;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using static Dims.Infrastructure.Persistence.SeedScenarios;
using static Dims.Tests.Results;

namespace Dims.Tests;

/// <summary>New seals on a case, the history of its seals, and the settings for cases (docs/test-scenarios.md, scenarios 272 to 278).</summary>
public class CaseSealTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado, int Wildfire)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var drs = await db.DisasterResponses.ToDictionaryAsync(d => d.DrNumber, d => d.Id);
        return (db, drs[TornadoDr], drs[WildfireDr]);
    }

    private static CasesController Cases(ApplicationDbContext db, AppRole role = AppRole.Admin, string name = "unit-test")
    {
        var user = new TestCurrentUser(role, name);
        return new CasesController(db, new DrAccessScope(db, user), user, NullLogger<CasesController>.Instance);
    }

    private static ShipmentsController Shipments(ApplicationDbContext db)
    {
        var user = new TestCurrentUser(AppRole.Admin);
        return new ShipmentsController(db, new DrAccessScope(db, user), user, NullLogger<ShipmentsController>.Instance);
    }

    private static Task<InventoryItem> ItemAsync(ApplicationDbContext db, int dr, string number) =>
        db.InventoryItems.SingleAsync(i => i.DisasterResponseId == dr && i.ItemNumber == number);

    private static Task<List<int>> InsideAsync(ApplicationDbContext db, int box) =>
        db.InventoryItems.Where(i => i.ParentCaseId == box).Select(i => i.Id).ToListAsync();

    private static async Task<CaseDto> SealAsync(ApplicationDbContext db, int dr, int box, string? number) =>
        ValueOf(await Cases(db).SetContents(dr, box, new SetCaseContentsDto(await InsideAsync(db, box), Sealed: true, SealNumber: number), default));

    private static async Task<List<CaseSealDto>> SealsAsync(ApplicationDbContext db, int dr, int box) => ValueOf(await Cases(db).Seals(dr, box, default));

    private static async Task SaveAsync(ApplicationDbContext db, CaseOptions options) => ValueOf(await new CaseOptionsController(db).Save(options, default));

    [Fact]
    public async Task Scenario_272_a_case_is_sealed_again_with_a_new_seal_and_its_number()
    {
        var (db, tornado, _) = await SeededAsync();
        var box = await ItemAsync(db, tornado, MixedBox);

        var made = await SealAsync(db, tornado, box.Id, "  A-1 ");
        Assert.Equal((true, "A-1"), (made.IsSealed, made.SealNumber));
        // Confirming a seal that was never broken keeps it.
        Assert.Equal("A-1", (await SealAsync(db, tornado, box.Id, null)).SealNumber);
        Assert.Single(await SealsAsync(db, tornado, box.Id));

        // Opened and sealed again, with a number nobody wrote down.
        var opened = ValueOf(await Cases(db).SetContents(tornado, box.Id, new SetCaseContentsDto(await InsideAsync(db, box.Id), Sealed: false), default));
        Assert.Equal((false, ""), (opened.IsSealed, opened.SealNumber));
        Assert.Equal((true, ""), ((await SealAsync(db, tornado, box.Id, null)).IsSealed, box.SealNumber));
        Assert.Equal(400, StatusOf(await Cases(db).SetContents(tornado, box.Id,
            new SetCaseContentsDto(await InsideAsync(db, box.Id), Sealed: true, SealNumber: new string('9', 41)), default)));
    }

    [Fact]
    public async Task Scenario_273_every_seal_a_case_has_had_is_kept_with_who_and_when()
    {
        var (db, tornado, _) = await SeededAsync();
        var box = await ItemAsync(db, tornado, ReceivedCaseLaptops);
        var seeded = await SealsAsync(db, tornado, box.Id);
        Assert.Equal([CaseSealNumber, EarlierCaseSealNumber], seeded.Select(s => s.Number));
        Assert.Equal([true, false], seeded.Select(s => s.BrokenAtUtc is null));
        Assert.All(seeded, s => Assert.Equal("logistics@example.org", s.SealedBy));

        // Replaced without opening it, even by one with the same number (or none) recorded.
        await SealAsync(db, tornado, box.Id, "B-2");
        await SealAsync(db, tornado, box.Id, "");
        await SealAsync(db, tornado, box.Id, "");
        // Taking something out through another screen breaks it too.
        (await db.InventoryItems.FirstAsync(i => i.ParentCaseId == box.Id)).ParentCaseId = null;
        box.IsSealed = false;
        await db.SaveChangesAsync();

        var seals = await SealsAsync(db, tornado, box.Id);
        Assert.Equal(["", "", "B-2", CaseSealNumber, EarlierCaseSealNumber], seals.Select(s => s.Number));
        Assert.All(seals, s => Assert.NotNull(s.BrokenAtUtc));
        Assert.All(seals.Take(3), s => Assert.Equal(("unit-test", "unit-test"), (s.SealedBy, s.BrokenBy)));
        Assert.Equal("", box.SealNumber);
    }

    [Fact]
    public async Task Scenario_273_changing_what_is_in_a_sealed_case_means_a_new_seal()
    {
        var (db, tornado, _) = await SeededAsync();
        var box = await ItemAsync(db, tornado, ReceivedCaseLaptops);
        var inside = await InsideAsync(db, box.Id);

        var packed = ValueOf(await Cases(db).SetContents(tornado, box.Id, new SetCaseContentsDto(inside.Skip(1).ToList(), Sealed: true), default));

        // The number belonged to the seal that had to be broken.
        Assert.Equal((true, ""), (packed.IsSealed, packed.SealNumber));
        Assert.Equal(3, (await SealsAsync(db, tornado, box.Id)).Count);
    }

    [Fact]
    public async Task Scenario_274_the_seals_of_another_DR_are_not_shown()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var box = await ItemAsync(db, tornado, ReceivedCaseLaptops);
        var laptop = await db.InventoryItems.FirstAsync(i => i.ParentCaseId == box.Id);

        Assert.Equal(404, StatusOf(await Cases(db).Seals(wildfire, box.Id, default)));
        Assert.Equal(404, StatusOf(await Cases(db, AppRole.DrUser, "dr.user@example.org").Seals(wildfire, box.Id, default)));
        Assert.Equal(2, ValueOf(await Cases(db, AppRole.DrUser, "dr.user@example.org").Seals(tornado, box.Id, default)).Count);
        Assert.Equal(404, StatusOf(await Cases(db).Seals(tornado, laptop.Id, default)));
    }

    [Fact]
    public async Task Scenario_275_the_packing_list_has_the_seal_the_case_left_with()
    {
        var (db, tornado, _) = await SeededAsync();
        var box = await ItemAsync(db, tornado, MixedBox);
        await SealAsync(db, tornado, box.Id, "LEFT-1");
        var lfc = await db.Locations.Where(l => l.IsLogisticsCenter).Select(l => l.Id).SingleAsync();
        var draft = ValueOf(await Shipments(db).Create(tornado, new CreateShipmentDto(box.LocationId!.Value, lfc, [new ShipCaseDto(box.Id, "794600009905", "FedEx")]), default));
        ValueOf(await Shipments(db).Ship(tornado, draft.Shipment.Id,
            new ShipShipmentDto(null, [new ShipCaseContentsDto(draft.Cases[0].Id, await InsideAsync(db, box.Id))]), default));
        async Task<string> ListAsync() => System.Text.Encoding.Latin1.GetString(
            Assert.IsType<FileContentResult>(await Shipments(db).PackingList(tornado, draft.Shipment.Id, default)).FileContents);
        Assert.Contains("Seal number: LEFT-1", await ListAsync());

        // Opened later: the list still says what it left with.
        foreach (var seal in db.CaseSeals.Where(s => s.CaseId == box.Id)) seal.BrokenAtUtc = DateTime.UtcNow.AddDays(1);
        await db.SaveChangesAsync();
        Assert.Contains("Seal number: LEFT-1", await ListAsync());
        await SaveAsync(db, new CaseOptions(UseSeals: false));
        Assert.DoesNotContain("Seal number", await ListAsync());
    }

    [Fact]
    public async Task Scenario_276_with_seals_off_packing_does_not_seal_and_what_was_recorded_stays()
    {
        var (db, tornado, _) = await SeededAsync();
        await SaveAsync(db, new CaseOptions(UseSeals: false));
        var box = await ItemAsync(db, tornado, MixedBox);
        var sealedBefore = await ItemAsync(db, tornado, ReceivedCaseLaptops);

        Assert.False((await SealAsync(db, tornado, box.Id, "A-1")).IsSealed);
        Assert.Empty(await SealsAsync(db, tornado, box.Id));
        // One that was sealed keeps its seal until it is opened.
        Assert.Equal(CaseSealNumber, (await SealAsync(db, tornado, sealedBefore.Id, null)).SealNumber);
        await Cases(db).SetContents(tornado, sealedBefore.Id, new SetCaseContentsDto((await InsideAsync(db, sealedBefore.Id)).Skip(1).ToList(), Sealed: true), default);
        Assert.False(sealedBefore.IsSealed);
        Assert.All(await SealsAsync(db, tornado, sealedBefore.Id), s => Assert.NotNull(s.BrokenAtUtc));

        var user = new TestCurrentUser(AppRole.Admin);
        var counts = new CountsController(db, new DrAccessScope(db, user), user, NullLogger<CountsController>.Instance);
        var sheet = System.Text.Encoding.Latin1.GetString(Assert.IsType<FileContentResult>(await counts.Sheet(tornado, box.LocationId!.Value, default)).FileContents);
        Assert.DoesNotContain("(Sealed) Tj", sheet);
    }

    [Fact]
    public async Task Scenario_277_the_look_of_cases_is_saved_for_everyone()
    {
        using var db = TestDbContextFactory.Create();
        var controller = new CaseOptionsController(db);
        Assert.Equal(new CaseOptions(), ValueOf(await controller.Get(default)));

        var own = new CaseOptions(true, "Teal", "None", "Red", "Bold", true);
        await SaveAsync(db, new CaseOptions(UseSeals: false));
        await SaveAsync(db, own);

        Assert.Equal(own, ValueOf(await controller.Get(default)));
        Assert.Single(db.AppSettings.Where(s => s.Key == AppSettingKeys.CaseOptions));
    }

    [Theory]
    [InlineData("Green", "Green", "Yellow", "Bold", true, false)]
    [InlineData("Green", "Yellow", "Yellow", "Bold", true, false)]
    [InlineData("None", "None", "None", "Regular", true, true)]
    [InlineData("Green", "Green", "Yellow", "Bold", false, true)] // the sealed color is not in use
    [InlineData("#ffffff", "Blue", "Yellow", "Bold", true, false)]
    [InlineData("Green", "Blue", "Yellow", "Heavy", true, false)]
    public void Scenario_278_colors_must_be_told_apart(string isSealed, string open, string maintenance, string weight, bool useSeals, bool fine) =>
        Assert.Equal(fine, new CaseOptions(useSeals, isSealed, open, maintenance, weight).Problem() is null);
}
