using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dims.Tests;

// Scenario 182 in docs/test-scenarios.md.
public class CountsReviewTests
{
    [Fact]
    public async Task Scenario_182_a_count_shows_what_does_not_match_then_updates_missing_stock()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var current = new TestCurrentUser(AppRole.Admin);
        var counts = new CountsController(db, new DrAccessScope(db, current), current, NullLogger<CountsController>.Instance);
        var lost = await db.InventoryItems.AsNoTracking().FirstAsync(i => i.Status == ItemStatus.Missing && i.IsActive);
        var dr = lost.DisasterResponseId;
        var shelf = await db.InventoryItems.Where(i => i.DisasterResponseId == dr && i.Status == ItemStatus.InStock && i.LocationId != null && i.Location!.DisasterResponseId == dr)
            .Select(i => i.LocationId!.Value).FirstAsync();
        var expected = await db.InventoryItems.AsNoTracking().Where(i => i.DisasterResponseId == dr && i.LocationId == shelf && i.Status == ItemStatus.InStock && i.IsActive).ToListAsync();
        var count = (await counts.Start(dr, new StartCountDto(shelf), default)).Result as Microsoft.AspNetCore.Mvc.CreatedAtActionResult;
        var id = ((CountSessionDetailDto)count!.Value!).Session.Id;
        await counts.Scan(dr, id, new ScanDto(lost.ItemNumber), default);
        await counts.Scan(dr, id, new ScanDto("NOT-A-NUMBER"), default);

        var review = (await counts.Review(dr, id, default)).Value!;
        Assert.Equal(expected.Count, review.Missing.Count);
        Assert.Equal(lost.ItemNumber, Assert.Single(review.Found).Number);
        Assert.Equal("NOT-A-NUMBER", Assert.Single(review.LeftAlone).Number);
        Assert.Equal(ItemStatus.Missing, (await db.InventoryItems.AsNoTracking().SingleAsync(i => i.Id == lost.Id)).Status);

        await counts.Complete(dr, id, default);

        var back = await db.InventoryItems.AsNoTracking().SingleAsync(i => i.Id == lost.Id);
        Assert.Equal((ItemStatus.InStock, shelf), (back.Status, back.LocationId!.Value));
        Assert.All(await db.InventoryItems.AsNoTracking().Where(i => expected.Select(e => e.Id).Contains(i.Id)).ToListAsync(), i => Assert.Equal(ItemStatus.Missing, i.Status));
    }
}
