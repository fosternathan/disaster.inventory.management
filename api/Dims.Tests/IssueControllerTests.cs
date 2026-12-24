using System.Text;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Dims.Application.Abstractions;
using Dims.Application.Documents;
using Microsoft.Extensions.Logging.Abstractions;
using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using static Dims.Infrastructure.Persistence.SeedScenarios;
using static Dims.Tests.Results;

namespace Dims.Tests;

/// <summary>Issue and return (scenarios 87 to 96). The rules come from the Access `Property Issue` forms and queries.</summary>
public class IssueControllerTests
{
    private const string Email = "dr.user@example.org";

    private sealed record World(ApplicationDbContext Db, int Dr, int OtherDr, int Hq, int Shelter, int Person)
    {
        public IssuesController Issues(AppRole role = AppRole.DrUser)
        {
            var current = new TestCurrentUser(role, Email);
            return new IssuesController(Db, new DrAccessScope(Db, current), current, NullLogger<IssuesController>.Instance);
        }

        public StaffController Staff(AppRole role = AppRole.DrUser)
        {
            var current = new TestCurrentUser(role, Email);
            return new StaffController(Db, new DrAccessScope(Db, current), current, NullLogger<StaffController>.Instance);
        }

        public Task<InventoryItem> Item(string number) => Db.InventoryItems.SingleAsync(i => i.DisasterResponseId == Dr && i.ItemNumber == number);

        public IssueItemsDto Issue(int[] items, int? person, Guid? request = null) =>
            new([.. items], Hq, "DisasterServicesTechnology", "Communications", "ServiceAssociate", person, "Charger", "Field work", request);
    }

    private static async Task<World> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var dr = await db.DisasterResponses.Where(d => d.DrNumber == TornadoDr).Select(d => d.Id).SingleAsync();
        var other = await db.DisasterResponses.Where(d => d.DrNumber == WildfireDr).Select(d => d.Id).SingleAsync();
        var hq = await db.Locations.Where(l => l.DisasterResponseId == dr && l.Code == HqCode).Select(l => l.Id).SingleAsync();
        var shelter = await db.Locations.Where(l => l.DisasterResponseId == dr && l.Code == ShelterCode).Select(l => l.Id).SingleAsync();
        var person = await db.Staff.Where(s => s.DisasterResponseId == dr && s.FirstName == "Alex").Select(s => s.Id).SingleAsync();
        return new World(db, dr, other, hq, shelter, person);
    }

    [Fact]
    public async Task Scenario_87_issuing_a_case_issues_its_contents_and_orphanable_items_leave_it()
    {
        var w = await SeededAsync();
        var phoneCase = await w.Item(PhoneCase);
        var issued = ValueOf(await w.Issues().Issue(w.Dr, w.Issue([phoneCase.Id], w.Person), default));

        Assert.Equal(8, issued.Count); // the case and the seven phones still in it
        Assert.All(issued, r => Assert.Equal("Alex Rivera", r.StaffName));
        Assert.Contains(issued, r => r.Comments.StartsWith($"Issued as contents of {PhoneCase}."));
        var phone = await w.Item("VZN-0104");
        Assert.Equal(ItemStatus.Issued, phone.Status);
        Assert.Null(phone.LocationId);
        Assert.Null(phone.ParentCaseId); // phones are orphanable
    }

    [Fact]
    public async Task Scenario_88_anything_issued_leaves_its_case_and_comes_back_loose()
    {
        var w = await SeededAsync();
        var phoneCase = await w.Item(PhoneCase);
        var cable = await w.Item("VZN-0104");
        cable.ItemTypeId = await w.Db.ItemTypes.Where(t => t.Name == "PWR").Select(t => t.Id).SingleAsync();
        await w.Db.SaveChangesAsync();

        var issued = ValueOf(await w.Issues().Issue(w.Dr, w.Issue([phoneCase.Id], w.Person), default));
        Assert.Null((await w.Item("VZN-0104")).ParentCaseId);

        ValueOf(await w.Issues().Return(w.Dr, new ReturnItemsDto([.. issued.Select(r => r.Id)], w.Shelter), default));
        var back = await w.Item("VZN-0104");
        Assert.Equal((ItemStatus.InStock, w.Shelter, (int?)null), (back.Status, back.LocationId!.Value, back.ParentCaseId));
    }

    [Fact]
    public async Task Scenario_89_a_type_that_needs_a_name_cannot_go_to_a_function_alone()
    {
        var w = await SeededAsync();
        var phone = await w.Item("VZN-0105");
        phone.ParentCaseId = null;
        await w.Db.SaveChangesAsync();
        var laptop = await w.Item(LaptopWithSerial);
        Assert.Equal(400, StatusOf(await w.Issues().Issue(w.Dr, w.Issue([phone.Id], null), default)));
        var issued = ValueOf(await w.Issues().Issue(w.Dr, w.Issue([laptop.Id], null), default));
        Assert.Null(Assert.Single(issued).StaffId);
    }

    [Fact]
    public async Task Scenario_90_only_items_in_stock_can_be_issued_and_nothing_is_issued_when_one_cannot()
    {
        var w = await SeededAsync();
        var laptop = await w.Item(LaptopWithSerial);
        var alreadyOut = await w.Item("VZN-0101");
        Assert.Equal(409, StatusOf(await w.Issues().Issue(w.Dr, w.Issue([laptop.Id, alreadyOut.Id], w.Person), default)));
        Assert.Equal(ItemStatus.InStock, (await w.Item(LaptopWithSerial)).Status);
        var retired = await w.Item(RetiredLaptop);
        Assert.Equal(409, StatusOf(await w.Issues().Issue(w.Dr, w.Issue([retired.Id], w.Person), default)));
    }

    [Fact]
    public async Task Scenario_91_returning_twice_changes_nothing_and_an_item_leaves_a_case_that_is_elsewhere()
    {
        var w = await SeededAsync();
        var laptop = await w.Item(LaptopWithSerial);
        var issued = ValueOf(await w.Issues().Issue(w.Dr, w.Issue([laptop.Id], w.Person), default));
        var request = new ReturnItemsDto([issued[0].Id], w.Shelter, "Screen cracked");
        var first = ValueOf(await w.Issues().Return(w.Dr, request, default));
        var again = ValueOf(await w.Issues().Return(w.Dr, request, default));

        Assert.Equal(first[0].ReturnedAtUtc, again[0].ReturnedAtUtc);
        Assert.Equal("Field work Return: Screen cracked", again[0].Comments);
        Assert.Equal(w.Shelter, (await w.Item(LaptopWithSerial)).LocationId);
    }

    [Fact]
    public async Task Scenario_92_a_replayed_issue_does_not_issue_twice()
    {
        var w = await SeededAsync();
        var laptop = await w.Item(LaptopWithSerial);
        var request = w.Issue([laptop.Id], w.Person, Guid.NewGuid());
        var first = ValueOf(await w.Issues().Issue(w.Dr, request, default));
        var again = ValueOf(await w.Issues().Issue(w.Dr, request, default));
        Assert.Equal(first[0].Id, Assert.Single(again).Id);
        Assert.Equal(1, await w.Db.IssueRecords.CountAsync(r => r.ItemId == laptop.Id && r.ReturnedAtUtc == null));
    }

    [Fact]
    public async Task Scenario_93_another_DR_cannot_be_seen_or_used()
    {
        var w = await SeededAsync();
        var theirs = await w.Db.InventoryItems.FirstAsync(i => i.DisasterResponseId == w.OtherDr && i.Status == ItemStatus.InStock);
        var theirRecord = await w.Db.IssueRecords.FirstAsync(r => r.DisasterResponseId == w.OtherDr);

        Assert.Equal(404, StatusOf(await w.Issues().GetAll(w.OtherDr, false, null, null, default)));
        Assert.Equal(404, StatusOf(await w.Staff().GetAll(w.OtherDr, default)));
        Assert.Equal(404, StatusOf(await w.Issues().Return(w.OtherDr, new ReturnItemsDto([theirRecord.Id], w.Hq), default)));
        Assert.Equal(400, StatusOf(await w.Issues().Issue(w.Dr, w.Issue([theirs.Id], w.Person), default)));
        Assert.Equal(404, StatusOf(await w.Issues().Return(w.Dr, new ReturnItemsDto([theirRecord.Id], w.Hq), default)));
    }

    [Fact]
    public async Task Scenario_94_without_the_issuing_permission_a_DR_user_can_only_view()
    {
        var w = await SeededAsync();
        var member = await w.Db.DisasterResponseUsers.SingleAsync(u => u.DisasterResponseId == w.Dr && u.UserEmail == Email);
        member.IsLead = false;
        member.CanIssue = false;
        await w.Db.SaveChangesAsync();
        var laptop = await w.Item(LaptopWithSerial);

        Assert.NotEmpty(ValueOf(await w.Issues().GetAll(w.Dr, true, null, null, default)));
        Assert.Equal(403, StatusOf(await w.Issues().Issue(w.Dr, w.Issue([laptop.Id], w.Person), default)));
        Assert.Equal(403, StatusOf(await w.Issues().Return(w.Dr, new ReturnItemsDto([1], w.Hq), default)));
        Assert.Equal(403, StatusOf(await w.Staff().Create(w.Dr, new CreateStaffDto("New", "Person"), default)));
    }

    [Fact]
    public async Task Scenario_95_a_DR_user_cannot_issue_out_of_a_warehouse()
    {
        var w = await SeededAsync();
        var lfc = await w.Db.Locations.SingleAsync(l => l.Code == LfcCode);
        var laptop = await w.Item(LaptopWithSerial);
        laptop.LocationId = lfc.Id;
        await w.Db.SaveChangesAsync();

        Assert.Equal(403, StatusOf(await w.Issues().Issue(w.Dr, w.Issue([laptop.Id], w.Person), default)));
        Assert.Single(ValueOf(await w.Issues(AppRole.Logistics).Issue(w.Dr, w.Issue([laptop.Id], w.Person), default)));
    }

    [Fact]
    public async Task Scenario_96_a_person_can_be_added_once_per_member_number_and_departed_staff_are_not_offered()
    {
        var w = await SeededAsync();
        var added = ValueOf(await w.Staff().Create(w.Dr, new CreateStaffDto(" Robin ", "Stone", "778899"), default));
        Assert.Equal(("Robin", "778899"), (added.FirstName, added.MemberNumber));
        Assert.Equal(409, StatusOf(await w.Staff().Create(w.Dr, new CreateStaffDto("Other", "Person", "778899"), default)));
        var people = ValueOf(await w.Staff().GetAll(w.Dr, default));
        Assert.Contains(people, p => p.Id == added.Id);
        Assert.Equal(404, StatusOf(await w.Issues().Gap(w.OtherDr, default)));
        Assert.DoesNotContain(people, p => p.Email == DepartedStaffEmail);
    }

    [Fact]
    public async Task Scenario_98_group_activity_and_position_must_go_together_and_are_kept_on_the_record()
    {
        var w = await SeededAsync();
        var laptop = await w.Item(LaptopWithSerial);
        var request = w.Issue([laptop.Id], w.Person);
        Assert.Equal(400, StatusOf(await w.Issues().Issue(w.Dr, request with { GroupCode = "" }, default)));
        Assert.Equal(400, StatusOf(await w.Issues().Issue(w.Dr, request with { ActivityCode = "Feeding" }, default))); // a Mass Care activity
        Assert.Equal(400, StatusOf(await w.Issues().Issue(w.Dr, request with { ActivityCode = null }, default)));
        Assert.Equal(400, StatusOf(await w.Issues().Issue(w.Dr, request with { PositionCode = "ChiefOfStaff" }, default)));

        var record = Assert.Single(ValueOf(await w.Issues().Issue(w.Dr, request, default)));
        Assert.Equal(("DisasterServicesTechnology", "Communications", "ServiceAssociate"), (record.GroupCode, record.ActivityCode, record.PositionCode));

        var gap = ValueOf(await w.Issues().Gap(w.Dr, default));
        Assert.Contains(gap.Groups, g => g.Code == "MassCare");
        Assert.Contains(gap.Combinations, c => c is { Group: "MassCare", Activity: "Feeding" });
        Assert.All(gap.Combinations, c => Assert.Null(GapDefaults.Problem(c.Group, c.Activity, c.Position)));
    }

    [Fact]
    public void Every_group_activity_and_position_combination_is_a_known_lookup_value()
    {
        var known = CatalogDefaults.LookupExtras.Select(v => (v.Category, v.Code)).ToHashSet();
        foreach (var c in GapDefaults.Combinations)
        {
            Assert.Contains((LookupCategory.FunctionalGroup, c.Group), known);
            if (c.Activity is not null) Assert.Contains((LookupCategory.Activity, c.Activity), known);
            if (c.Position is not null) Assert.Contains((LookupCategory.StaffPosition, c.Position), known);
        }
    }

    private sealed class FakeEmail(bool fails = false) : IEmailSender
    {
        public List<(string To, string Subject, string Name, byte[] Attachment)> Sent { get; } = [];

        public Task SendAsync(string from, IReadOnlyList<string> to, string subject, string body, string attachmentName,
            string attachmentContentType, byte[] attachment, CancellationToken ct)
        {
            if (fails) throw new InvalidOperationException("smtp down");
            Sent.Add((to.Single(), subject, attachmentName, attachment));
            return Task.CompletedTask;
        }
    }

    private static IssueDocumentsController Documents(World w, FakeEmail email, AppRole role = AppRole.DrUser)
    {
        var current = new TestCurrentUser(role, Email);
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Email:FromAddress"] = "dims@example.org" }).Build();
        return new IssueDocumentsController(w.Db, new DrAccessScope(w.Db, current), current, email, configuration, NullLogger<IssueDocumentsController>.Instance);
    }

    [Fact]
    public async Task Scenario_101_the_issue_document_lists_everything_issued_together_and_is_emailed_to_the_person()
    {
        var w = await SeededAsync();
        var person = await w.Db.Staff.SingleAsync(s => s.Id == w.Person);
        person.Email = "alex@example.org";
        await w.Db.SaveChangesAsync();
        var laptop = await w.Item(LaptopWithSerial);
        var phoneCase = await w.Item(PhoneCase);
        var issued = ValueOf(await w.Issues().Issue(w.Dr, w.Issue([laptop.Id, phoneCase.Id], w.Person), default));
        Assert.All(issued, r => Assert.Equal("alex@example.org", r.StaffEmail));
        var email = new FakeEmail();

        var file = Assert.IsType<FileContentResult>(await Documents(w, email).Download(w.Dr, issued[0].Id, "America/Chicago", default));
        var text = Encoding.Latin1.GetString(file.FileContents);
        Assert.StartsWith("%PDF-1.4", text);
        Assert.Contains("TECHNOLOGY EQUIPMENT LOAN RECORD", text);
        Assert.DoesNotContain("4611C", text);
        Assert.DoesNotContain("Rev.", text);
        Assert.Contains("Alex Rivera", text);
        Assert.Contains("Disaster Services Technology / Communications", text);
        Assert.All(issued, r => Assert.Contains(r.ItemNumber, text));

        var sent = ValueOf(await Documents(w, email).Email(w.Dr, issued[^1].Id, null, default));
        Assert.Equal("alex@example.org", sent.SentTo);
        var message = Assert.Single(email.Sent);
        Assert.Equal("alex@example.org", message.To);
        Assert.EndsWith(".pdf", message.Name);
    }

    [Fact]
    public async Task Scenario_102_no_address_no_email_and_the_document_stays_inside_its_DR()
    {
        var w = await SeededAsync();
        var person = await w.Db.Staff.SingleAsync(s => s.Id == w.Person);
        person.Email = "";
        await w.Db.SaveChangesAsync();
        var laptop = await w.Item(LaptopWithSerial);
        var record = Assert.Single(ValueOf(await w.Issues().Issue(w.Dr, w.Issue([laptop.Id], w.Person), default)));
        var email = new FakeEmail();

        Assert.Equal(400, StatusOf(await Documents(w, email).Email(w.Dr, record.Id, null, default)));
        Assert.Equal(404, StatusOf(await Documents(w, email).Email(w.OtherDr, record.Id, null, default)));
        Assert.IsType<NotFoundResult>(await Documents(w, email, AppRole.Admin).Download(w.OtherDr, record.Id, null, default));
        Assert.Empty(email.Sent);

        person.Email = "alex@example.org";
        await w.Db.SaveChangesAsync();
        Assert.Equal(502, StatusOf(await Documents(w, new FakeEmail(fails: true)).Email(w.Dr, record.Id, null, default)));
    }

    [Fact]
    public void A_long_issue_runs_to_more_pages()
    {
        var items = Enumerable.Range(1, 90).Select(i => new LoanRecordItem($"LT-{i:000}", "Laptop (spare) 14\" é", $"SN{i}", DateTime.UtcNow, null)).ToList();
        var pdf = Encoding.Latin1.GetString(LoanRecordDocument.Create(new LoanRecord("1-27", "Test", "Zoë Núñez", "1", "", "", "Logistics", "", "HQ", "x", DateTime.UtcNow, "", items)));
        Assert.Contains("/Count 3 ", pdf);
        Assert.Contains("Page 3 of 3", pdf);
        Assert.Contains("Laptop \\(spare\\)", pdf);
    }

    [Fact]
    public async Task Scenario_103_the_ticked_accessories_go_on_each_items_record_and_document()
    {
        var w = await SeededAsync();
        var laptop = await w.Item(LaptopWithSerial);
        var phoneCase = await w.Item(PhoneCase);
        var phone = await w.Item("VZN-0104");
        var request = w.Issue([laptop.Id, phoneCase.Id], w.Person) with
        {
            Accessories = "Headset",
            ItemAccessories = new() { [laptop.Id] = ["Mouse", "Cable Lock"], [phone.Id] = ["Car Charger"] },
        };

        var issued = ValueOf(await w.Issues().Issue(w.Dr, request, default));

        Assert.Equal("Mouse, Cable Lock, Headset", issued.Single(r => r.ItemId == laptop.Id).Accessories);
        Assert.Equal("Car Charger", issued.Single(r => r.ItemId == phone.Id).Accessories); // case contents get only their own
        var file = Assert.IsType<FileContentResult>(await Documents(w, new FakeEmail()).Download(w.Dr, issued[0].Id, null, default));
        var text = Encoding.Latin1.GetString(file.FileContents);
        Assert.Contains("Accessories: Mouse, Cable Lock, Headset", text);
        Assert.Contains("Accessories: Car Charger", text);
    }
}
