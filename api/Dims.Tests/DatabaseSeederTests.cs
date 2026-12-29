using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Dims.Tests;

public class DatabaseSeederTests
{
    [Fact]
    public async Task Sample_data_has_open_and_closed_disaster_responses_and_assigns_the_scoped_user_to_one()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedAsync(db);

        var drs = await db.DisasterResponses.Include(d => d.Users).ToListAsync();
        Assert.Contains(drs, d => d.Status == DisasterResponseStatus.Closed);
        Assert.Contains(drs, d => d.Status == DisasterResponseStatus.Open);
        Assert.Single(drs, d => d.Users.Count > 0);
        Assert.Equal(drs.Count, drs.Select(d => d.DrNumber).Distinct().Count());
    }

    [Fact]
    public async Task SeedIfEmpty_never_replaces_existing_data()
    {
        await using var db = TestDbContextFactory.Create();
        Seed.DisasterResponse(db, "111-26");

        var seeded = await DatabaseSeeder.SeedIfEmptyAsync(db);

        Assert.False(seeded);
        Assert.Equal(["111-26"], db.DisasterResponses.Select(d => d.DrNumber));
    }

    [Fact]
    public async Task Sample_users_exist_for_every_role_below_admin_and_are_not_duplicated_by_a_reseed()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedAsync(db);
        await DatabaseSeeder.SeedAsync(db);

        Assert.Equal(DatabaseSeeder.SampleUsers.Count + 1, db.AppUsers.Count());
        Assert.Contains(db.AppUsers, u => u.Role == AppRole.DrUser);
    }

    [Fact]
    public async Task Test_data_includes_every_lookup_including_the_states_and_territories()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedTrainingAsync(db, 1, new DateOnly(2026, 11, 1));

        Assert.True(db.LookupValues.Count(l => l.Category == LookupCategory.State) >= 50);
        Assert.Contains(db.LookupValues, l => l.Category == LookupCategory.ReturnMethod && l.Code == "FedExShipManager");
    }

    [Fact]
    public async Task Training_data_numbers_the_disaster_responses_99n_with_the_fiscal_year()
    {
        await using var db = TestDbContextFactory.Create();

        var created = await DatabaseSeeder.SeedTrainingAsync(db, 2, new DateOnly(2026, 11, 1));

        Assert.Equal(2, created);
        Assert.Equal(["991-27", "992-27"], db.DisasterResponses.OrderBy(d => d.DrNumber).Select(d => d.DrNumber));
    }
}
