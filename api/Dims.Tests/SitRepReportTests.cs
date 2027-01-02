using System.Text;
using Dims.Api.Controllers;
using Dims.Application.Abstractions;
using Dims.Application.Documents;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace Dims.Tests;

// Scenarios 280 to 287 in docs/test-scenarios.md.
public class SitRepReportTests
{
    private static readonly DateOnly Today = DateOnly.FromDateTime(DateTime.UtcNow);

    private sealed class Sender : IEmailSender
    {
        public (string Body, string Name, string Type, byte[] Attachment)? Sent;
        public Task SendAsync(string from, IReadOnlyList<string> to, string subject, string body, string attachmentName, string attachmentContentType, byte[] attachment, CancellationToken ct)
        {
            Sent = (body, attachmentName, attachmentContentType, attachment);
            return Task.CompletedTask;
        }
    }

    private static async Task<(ApplicationDbContext Db, int Tornado, int Wildfire)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var drs = await db.DisasterResponses.ToDictionaryAsync(d => d.DrNumber, d => d.Id);
        return (db, drs[SeedScenarios.TornadoDr], drs[SeedScenarios.WildfireDr]);
    }

    private static SitRepsController SitReps(ApplicationDbContext db, AppRole role = AppRole.Admin, IEmailSender? sender = null)
    {
        var current = new TestCurrentUser(role, "dr.user@example.org");
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Email:FromAddress"] = "dims@example.org" }).Build();
        return new SitRepsController(db, new DrAccessScope(db, current), current, sender, configuration);
    }

    private static int? StatusOf(object? result) => (result as ObjectResult)?.StatusCode ?? (result as StatusCodeResult)?.StatusCode;

    private static async Task<int> CreateAsync(ApplicationDbContext db, int drId, SitRepDto dto) =>
        ((SitRepDto)((OkObjectResult)await SitReps(db).Create(drId, dto, default)).Value!).Id;

    private static List<string> Lines(SitRepDetailDto report, string title) => report.Sections.Single(s => s.Title == title || s.Title.StartsWith(title + " ")).Lines;

    private static Staff Person(int drId, string last, int? arrived, int? departed = null, bool active = true) => new()
    {
        DisasterResponseId = drId,
        FirstName = "Pat",
        LastName = last,
        FunctionalGroupCode = "MassCare",
        PositionCode = "Manager",
        IsActive = active,
        ArrivedOn = arrived is { } a ? Today.AddDays(a) : null,
        DepartedOn = departed is { } d ? Today.AddDays(d) : null,
    };

    [Fact]
    public async Task Scenario_280_every_part_is_saved_and_read_back_in_order_without_the_empty_ones()
    {
        var (db, _, wildfire) = await SeededAsync();
        var id = await CreateAsync(db, wildfire, new SitRepDto(0, Today.AddDays(-1), "Shelter open.", Planned: "Move the kitchen.\r\n- Two laptops", StaffNotes: "Short today.",
            StaffingNeeds: "One manager.", InventoryNeeds: "Ten phones."));

        var report = (await SitReps(db, AppRole.Viewer).Get(wildfire, id, default)).Value!;

        Assert.Equal(["Inventory on the way", "Current staff", "What happened since the last report", "What is being planned", "Staffing needs", "Anticipated inventory needs"],
            report.Sections.Select(s => s.Title).Where(t => !t.StartsWith("Equipment")));
        Assert.Equal(["Move the kitchen.", "- Two laptops"], Lines(report, "What is being planned"));
        Assert.Equal("Short today.", Lines(report, "Current staff")[^1]);

        var tooLong = await SitReps(db).Update(wildfire, id, report.Report with { InventoryNeeds = new string('x', 4001) }, default);
        Assert.Contains("Anticipated inventory needs", (string)((BadRequestObjectResult)tooLong).Value!);
    }

    [Fact]
    public async Task Scenario_281_the_staff_are_counted_from_their_dates()
    {
        var (db, _, wildfire) = await SeededAsync();
        db.Staff.RemoveRange(db.Staff.Where(s => s.DisasterResponseId == wildfire));
        db.SitReps.RemoveRange(db.SitReps.Where(s => s.DisasterResponseId == wildfire));
        db.SitReps.Add(new SitRep { DisasterResponseId = wildfire, ReportDate = Today.AddDays(-2), Summary = "Last one." });
        db.Staff.AddRange(
            Person(wildfire, "Undated", null),
            Person(wildfire, "Longago", -30),
            Person(wildfire, "Sameday", -2), // the day of the last report, perhaps after it was written
            Person(wildfire, "Newtoday", 0),
            Person(wildfire, "Goessoon", -30, 7),
            Person(wildfire, "Goeslater", -30, 8),
            Person(wildfire, "Goestoday", -30, 0, active: false),
            Person(wildfire, "Wentbefore", -30, -3, active: false),
            Person(wildfire, "Noleavedate", -30, null, active: false),
            Person(wildfire, "Comesoon", 7),
            Person(wildfire, "Comeslater", 8));
        await db.SaveChangesAsync();

        var figures = await SitRepFigureReader.ReadAsync(db, wildfire, Today, default);

        static string[] Names(List<SitRepPerson> people) => people.Select(p => p.Name.Split(' ')[1]).ToArray();
        Assert.Equal(6, figures.OnDr);
        var group = Assert.Single(figures.Groups);
        Assert.Equal(("Mass Care", 6), (group.Name, group.Count));
        Assert.Equal(6, group.People!.Count);
        Assert.Contains("Pat Undated, Manager", group.People);
        Assert.Equal(Today.AddDays(-2), figures.Since);
        Assert.Equal(["Sameday", "Newtoday"], Names(figures.Arrived));
        Assert.Equal(["Goestoday"], Names(figures.Left));
        Assert.Equal(["Comesoon"], Names(figures.Arriving));
        Assert.Equal(["Goessoon"], Names(figures.Leaving));
        Assert.Equal(new SitRepPerson("Pat Comesoon", "Manager", "Mass Care", Today.AddDays(7)), figures.Arriving[0]);

        // Without an earlier report it looks back a week.
        Assert.Equal(Today.AddDays(-12), (await SitRepFigureReader.ReadAsync(db, wildfire, Today.AddDays(-5), default)).Since);
    }

    [Fact]
    public async Task Scenario_282_a_filed_report_keeps_its_staff_and_equipment_until_asked_to_replace_them()
    {
        var (db, _, wildfire) = await SeededAsync();
        var id = await CreateAsync(db, wildfire, new SitRepDto(0, Today.AddDays(-1), "Filed."));
        var filed = (await SitReps(db).Get(wildfire, id, default)).Value!;

        db.Staff.Add(Person(wildfire, "Later", -1));
        foreach (var item in await db.InventoryItems.Where(i => i.DisasterResponseId == wildfire).ToListAsync()) item.IsActive = false;
        await db.SaveChangesAsync();
        await SitReps(db).Update(wildfire, id, filed.Report with { Summary = "Filed, spelling fixed." }, default);

        var later = (await SitReps(db).Get(wildfire, id, default)).Value!;
        Assert.Equal(["Filed, spelling fixed."], Lines(later, "What happened"));
        Assert.Equal(Lines(filed, "Current staff"), Lines(later, "Current staff"));
        Assert.Equal(Lines(filed, "Equipment"), Lines(later, "Equipment"));

        await SitReps(db).Update(wildfire, id, later.Report with { RefreshFigures = true }, default);
        var replaced = (await SitReps(db).Get(wildfire, id, default)).Value!;
        Assert.Contains(Lines(replaced, "Current staff"), l => l.Contains("- Pat Later"));
        Assert.NotEqual(Lines(filed, "Equipment"), Lines(replaced, "Equipment"));
        // The log says the figures were taken, without the names in them.
        var logged = await db.AuditLog.Where(a => a.EntityName == nameof(SitRep) && a.FieldName == nameof(SitRep.FiguresJson) && a.EntityId == id).ToListAsync();
        Assert.Equal(["(figures)", "(figures)"], logged.Select(a => a.NewValue));
    }

    [Fact]
    public async Task Scenario_283_the_sample_reports_read_as_filed_and_the_oldest_says_its_numbers_were_not_kept()
    {
        var (db, tornado, _) = await SeededAsync();
        var reports = (await SitReps(db).GetAll(tornado, default)).Value!;

        var newest = (await SitReps(db).Get(tornado, reports[0].Id, default)).Value!;
        Assert.Contains(Lines(newest, "Current staff"), l => l.StartsWith("- Morgan Lee"));
        Assert.Contains(Lines(newest, "Current staff"), l => l.StartsWith("- Blake Nguyen"));
        Assert.Contains("- Laptops: 40 in stock, 13 issued", Lines(newest, "Equipment"));

        var oldest = (await SitReps(db).Get(tornado, reports[^1].Id, default)).Value!;
        Assert.Equal(["Staff numbers were not kept when this report was filed."], Lines(oldest, "Current staff"));
        Assert.DoesNotContain(oldest.Sections, s => s.Title.StartsWith("Equipment"));

        // What the samples say about people coming and going is what the staff screen would give.
        var now = await SitRepFigureReader.ReadAsync(db, tornado, Today, default);
        Assert.Equal(["Morgan Lee"], now.Arriving.Select(p => p.Name));
        Assert.Equal(["Blake Nguyen"], now.Leaving.Select(p => p.Name));
    }

    [Fact]
    public async Task Scenario_287_what_is_on_a_truck_is_listed_and_what_was_received_is_not()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var figures = await SitRepFigureReader.ReadAsync(db, tornado, Today, default);

        var coming = Assert.Single(figures.Coming!); // the tablet case of the same shipment has arrived
        Assert.Equal((SeedScenarios.PartialOnTruckCase, 2, "2 Router - Cellular", SeedScenarios.PartialOnTruckTracking), (coming.Number, coming.Items, coming.Contents, coming.Tracking));
        var going = Assert.Single(figures.Going!);
        Assert.Equal((SeedScenarios.ReturnCase, "2 Laptop: Dell E5480", "Logistics Fulfillment Center"), (going.Number, going.Contents, going.Place));

        var lines = SitRepDocument.FigureSections(figures)[0].Lines;
        Assert.Equal("Coming to the DR: 1 case, 2 items", lines[0]);
        Assert.Equal("Sent from the DR: 1 case, 2 items", lines[2]);

        // One DR sending straight to another: each sees it from its own side, and nobody else's.
        var shipment = await db.Shipments.Include(s => s.ToLocation).SingleAsync(s => s.Cases.Any(c => c.CaseItem!.ItemNumber == SeedScenarios.ReturnCase));
        (shipment.FromDisasterResponseId, shipment.DisasterResponseId) = (tornado, wildfire);
        shipment.ToLocation = await db.Locations.FirstAsync(l => l.DisasterResponseId == wildfire);
        await db.SaveChangesAsync();
        Assert.Equal(SeedScenarios.ReturnCase, Assert.Single((await SitRepFigureReader.ReadAsync(db, tornado, Today, default)).Going!).Number);
        var theirs = await SitRepFigureReader.ReadAsync(db, wildfire, Today, default);
        Assert.Equal(SeedScenarios.ReturnCase, Assert.Single(theirs.Coming!).Number);
        Assert.Empty(theirs.Going!);
    }

    [Fact]
    public void Scenario_287_figures_saved_before_names_and_shipments_were_kept_still_read()
    {
        const string old = """{"AsOf":"2026-12-31","Since":"2026-12-30","OnDr":2,"Groups":[{"Name":"Mass Care","Count":2}],"Arrived":[],"Left":[],"Arriving":[],"Leaving":[],"EquipmentOn":"2026-12-31","Equipment":[{"Name":"Laptops","InStock":1,"Issued":0}]}""";
        var sections = SitRepDocument.Sections(new SitRepDto(1, Today, "Old."), SitRepFigureReader.FromJson(old));

        Assert.Equal(["Current staff", "Equipment on 12/31/2026", "What happened since the last report"], sections.Select(s => s.Title));
        Assert.Contains("- Mass Care: 2", sections[0].Lines);
    }

    [Fact]
    public async Task Scenario_284_a_previous_report_prints_and_is_emailed_whole_with_the_PDF()
    {
        var (db, tornado, _) = await SeededAsync();
        var previous = (await SitReps(db).GetAll(tornado, default)).Value![1];
        var sender = new Sender();

        var file = Assert.IsType<FileContentResult>(await SitReps(db, AppRole.Viewer).Pdf(tornado, previous.Id, default));
        Assert.IsType<OkObjectResult>(await SitReps(db, sender: sender).Email(tornado, previous.Id, default));

        var name = $"sitrep-{SeedScenarios.TornadoDr}-{previous.ReportDate:yyyyMMdd}.pdf";
        Assert.Equal((name, "application/pdf"), (file.FileDownloadName, file.ContentType));
        var sent = sender.Sent!.Value;
        Assert.Equal((name, "application/pdf"), (sent.Name, sent.Type));
        Assert.Equal(file.FileContents, sent.Attachment);
        foreach (var text in new[] { "WHAT IS BEING PLANNED\nSet up the disaster kitchen in Wingo.", "- Morgan Lee, Supervisor, Mass Care", "- 10 laptops for the kitchen", "- Laptops: 41 in stock, 12 issued" })
            Assert.Contains(text, sent.Body);
        Assert.Contains("(10 laptops for the kitchen)", Encoding.Latin1.GetString(file.FileContents));
    }

    [Fact]
    public void Scenario_285_a_long_report_runs_over_pages_and_pasted_bullets_print()
    {
        var text = string.Join('\n', Enumerable.Range(1, 120).Select(i => $"• Line {i} of the day…"));
        var report = new SitRepDto(1, Today, text, "writer@example.org");

        var pdf = Encoding.Latin1.GetString(SitRepDocument.Pdf("DIMS", "466-22", "Tornado", report, SitRepDocument.Sections(report, null)));

        Assert.Contains("Page 3 of 3", pdf);
        Assert.Contains("(Line 120 of the day...)", pdf);
        Assert.DoesNotContain("?", pdf.Replace("%?", ""));
    }

    [Fact]
    public async Task Scenario_286_another_DRs_report_and_people_without_staffing_screens_are_kept_out()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var theirs = (await SitReps(db).GetAll(wildfire, default)).Value![0].Id;

        Assert.Equal(404, StatusOf((await SitReps(db).Get(tornado, theirs, default)).Result));
        Assert.Equal(404, StatusOf(await SitReps(db).Pdf(tornado, theirs, default)));
        Assert.Equal(404, StatusOf(await SitReps(db).Email(tornado, theirs, default)));
        // The sample DR user is on the tornado DR only.
        var mine = (await SitReps(db).GetAll(tornado, default)).Value![0].Id;
        Assert.Equal(403, StatusOf((await SitReps(db, AppRole.DrUser).Get(tornado, mine, default)).Result));
        Assert.Equal(403, StatusOf(await SitReps(db, AppRole.DrUser).Pdf(tornado, mine, default)));
        Assert.Equal(403, StatusOf((await SitReps(db, AppRole.Logistics).Figures(tornado, Today, default)).Result));
        Assert.Equal(404, StatusOf((await SitReps(db, AppRole.DrUser).Get(wildfire, theirs, default)).Result));
        Assert.Equal(400, StatusOf((await SitReps(db).Figures(tornado, Today.AddDays(9), default)).Result));
    }
}
