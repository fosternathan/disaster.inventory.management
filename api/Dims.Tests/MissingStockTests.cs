using Microsoft.AspNetCore.Mvc.Infrastructure;
using Dims.Api.Controllers;
using Dims.Api.Services;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Enums;
using Dims.Infrastructure.Services;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dims.Tests;

// Scenarios 147 to 151 in docs/test-scenarios.md.
public class MissingStockTests
{
    private static async Task<(ApplicationDbContext Db, int Tornado, int Wildfire)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var drs = await db.DisasterResponses.ToDictionaryAsync(d => d.DrNumber, d => d.Id);
        return (db, drs[SeedScenarios.TornadoDr], drs[SeedScenarios.WildfireDr]);
    }

    private static MissingStockController Center(ApplicationDbContext db, AppRole role = AppRole.Logistics) =>
        new(db, new TestCurrentUser(role), NullLogger<MissingStockController>.Instance);

    private static ConfirmationsController Confirmations(ApplicationDbContext db)
    {
        var current = new TestCurrentUser(AppRole.Admin);
        return new ConfirmationsController(db, new DrAccessScope(db, current), current);
    }

    private static async Task<Domain.Entities.InventoryItem> GoMissingAsync(ApplicationDbContext db, int drId)
    {
        var item = await db.InventoryItems.FirstAsync(i => i.DisasterResponseId == drId && i.Status == ItemStatus.InStock && i.ParentCaseId == null && !i.ItemType!.IsCase);
        item.Status = ItemStatus.Missing;
        item.LocationId = null;
        await db.SaveChangesAsync();
        return item;
    }

    private static int? StatusOf<T>(ActionResult<T> result) => (result.Result as ObjectResult)?.StatusCode ?? (result.Result as StatusCodeResult)?.StatusCode;

    [Fact]
    public async Task Scenario_147_missing_stock_emails_the_center_and_leaves_the_DRs_inventory()
    {
        var (db, tornado, _) = await SeededAsync();
        db.Outbox.RemoveRange(db.Outbox);
        await db.SaveChangesAsync();

        var item = await GoMissingAsync(db, tornado);

        var email = Assert.Single(await db.Outbox.ToListAsync());
        Assert.Equal(SeedScenarios.CenterContactEmail, email.To);
        Assert.Contains(item.ItemNumber, email.Body);
        var current = new TestCurrentUser(AppRole.Admin);
        var inventory = new InventoryController(db, new DrAccessScope(db, current), current, NullLogger<InventoryController>.Instance);
        var shown = (await inventory.GetAll(tornado, null, null, null, null, null, false, default)).Value!;
        Assert.DoesNotContain(shown, i => i.Id == item.Id);
        Assert.Contains((await Center(db).GetAll(default)).Value!, i => i.Id == item.Id);
        Assert.Equal(403, StatusOf(await Center(db, AppRole.DrUser).GetAll(default)));
    }

    // Scenario 181 in docs/test-scenarios.md.
    [Fact]
    public async Task Scenario_181_a_DR_user_even_the_lead_cannot_place_missing_stock_in_another_DR()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var item = await db.InventoryItems.AsNoTracking().FirstAsync(i => i.Status == ItemStatus.Missing && i.IsActive);
        var elsewhere = await db.Locations.AsNoTracking().FirstAsync(l => l.DisasterResponseId != null && l.DisasterResponseId != item.DisasterResponseId);
        var lead = await db.DisasterResponseUsers.FirstAsync();
        lead.IsLead = true;
        await db.SaveChangesAsync();

        var tried = await Center(db, AppRole.DrUser).Found(item.Id, new FoundItemDto(elsewhere.Id), default);

        Assert.Equal(403, ((IStatusCodeActionResult)tried).StatusCode);
        var after = await db.InventoryItems.AsNoTracking().SingleAsync(i => i.Id == item.Id);
        Assert.Equal((item.DisasterResponseId, ItemStatus.Missing), (after.DisasterResponseId, after.Status));
    }

    [Fact]
    public async Task Scenario_148_an_item_found_on_another_DR_joins_it_and_the_lead_is_told()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var item = await GoMissingAsync(db, tornado);
        item.ItemNumber = "ONLY-HERE-1";
        await db.SaveChangesAsync();
        var place = await db.Locations.FirstAsync(l => l.DisasterResponseId == wildfire && l.DateClosed == null);
        var lead = new Domain.Entities.DisasterResponseUser { DisasterResponseId = wildfire, UserEmail = "lead@example.org", IsLead = true };
        db.DisasterResponseUsers.Add(lead);
        await db.SaveChangesAsync();

        Assert.IsType<NoContentResult>(await Center(db).Found(item.Id, new FoundItemDto(place.Id), default));

        Assert.Equal((wildfire, ItemStatus.InStock, (int?)place.Id, (int?)null), (item.DisasterResponseId, item.Status, item.LocationId, item.ParentCaseId));
        Assert.Contains(await db.Outbox.ToListAsync(), e => e.To == lead.UserEmail && e.Subject.Contains(item.ItemNumber));
        var waiting = (await Confirmations(db).GetPending(wildfire, default)).Value!;
        Assert.Contains(waiting, c => c.ItemId == item.Id);
        // Recording it a second time is refused: it is no longer missing.
        Assert.IsType<ConflictObjectResult>(await Center(db).Found(item.Id, new FoundItemDto(place.Id), default));
    }

    [Fact]
    public async Task Scenario_149_an_item_that_is_not_at_the_site_goes_back_to_missing()
    {
        var (db, tornado, _) = await SeededAsync();
        var waiting = Assert.Single((await Confirmations(db).GetPending(tornado, default)).Value!);
        db.Outbox.RemoveRange(db.Outbox);
        await db.SaveChangesAsync();

        Assert.IsType<NoContentResult>(await Confirmations(db).Confirm(tornado, waiting.Id, new ConfirmItemDto(false), default));

        var item = await db.InventoryItems.SingleAsync(i => i.Id == waiting.ItemId);
        Assert.Equal(ItemStatus.Missing, item.Status);
        Assert.Single(await db.Outbox.ToListAsync());
        Assert.Empty((await Confirmations(db).GetPending(tornado, default)).Value!);
    }

    [Fact]
    public async Task Scenario_150_a_confirmed_item_stays_and_another_DR_cannot_answer_for_it()
    {
        var (db, tornado, wildfire) = await SeededAsync();
        var waiting = Assert.Single((await Confirmations(db).GetPending(tornado, default)).Value!);

        Assert.IsType<NotFoundResult>(await Confirmations(db).Confirm(wildfire, waiting.Id, new ConfirmItemDto(false), default));
        Assert.IsType<NoContentResult>(await Confirmations(db).Confirm(tornado, waiting.Id, new ConfirmItemDto(true), default));

        Assert.Equal(ItemStatus.InStock, (await db.InventoryItems.SingleAsync(i => i.Id == waiting.ItemId)).Status);
    }

    private sealed class FakeSender(bool fails) : IEmailSender
    {
        public List<string> Sent { get; } = [];

        public Task SendAsync(string from, IReadOnlyList<string> to, string subject, string body,
            string attachmentName, string attachmentContentType, byte[] attachment, CancellationToken ct)
        {
            if (fails) throw new InvalidOperationException("No mail server.");
            Sent.AddRange(to);
            return Task.CompletedTask;
        }
    }

    [Fact]
    public async Task Scenario_151_queued_email_is_sent_once_and_a_failing_one_is_given_up_on()
    {
        var (db, tornado, _) = await SeededAsync();
        await GoMissingAsync(db, tornado);
        var broken = new FakeSender(fails: true);
        for (var i = 0; i < OutboxSender.MaxAttempts + 1; i++)
            await OutboxSender.SendPendingAsync(db, broken, "dims@example.org", NullLogger.Instance, default);
        Assert.All(await db.Outbox.ToListAsync(), e => Assert.Equal((OutboxSender.MaxAttempts, (DateTime?)null), (e.Attempts, e.SentAtUtc)));

        foreach (var email in db.Outbox) email.Attempts = 0;
        await db.SaveChangesAsync();
        var sender = new FakeSender(fails: false);
        await OutboxSender.SendPendingAsync(db, sender, "dims@example.org", NullLogger.Instance, default);
        await OutboxSender.SendPendingAsync(db, sender, "dims@example.org", NullLogger.Instance, default);
        Assert.Equal(await db.Outbox.CountAsync(), sender.Sent.Count);
    }
}
