using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using static Dims.Tests.Results;

namespace Dims.Tests;

public class LookupsControllerTests
{
    private static LookupsController As(Dims.Infrastructure.Persistence.ApplicationDbContext db, AppRole role) => new(db, new TestCurrentUser(role));


    [Fact]
    public async Task Listing_returns_every_seeded_default_once_and_only_active_values()
    {
        await using var db = TestDbContextFactory.Create();
        await LookupSeeder.EnsureDefaultsAsync(db); // the API seeds the built-in values at startup
        var controller = As(db, AppRole.FullAccess);

        var first = ValueOf(await controller.GetAll(false, default));
        var second = ValueOf(await controller.GetAll(false, default));

        Assert.Equal(LookupDefaults.All.Count, first.Count);
        Assert.Equal(first.Count, second.Count);
        Assert.Contains(first, l => l.Category == "ShippingCarrier" && l.Code == "FedEx");
    }

    [Fact]
    public void State_defaults_cover_every_state_and_territory_with_unique_codes()
    {
        var states = LookupDefaults.All.Where(l => l.Category == LookupCategory.State).ToList();

        Assert.Equal(56, states.Count); // 50 states + DC + 5 territories
        Assert.Equal(states.Count, states.Select(s => s.Code).Distinct().Count());
        Assert.All(states, s => Assert.Equal(2, s.Code.Length));
        Assert.Contains(states, s => s.Code == "PR");
        Assert.Contains(states, s => s.Code == "DC");
    }

    [Fact]
    public async Task Only_admins_can_see_hidden_values_or_change_anything()
    {
        await using var db = TestDbContextFactory.Create();
        var controller = As(db, AppRole.FullAccess);

        Assert.Equal(403, StatusOf(await controller.GetAll(true, default)));
        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(LookupsController), nameof(LookupsController.Create));
        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(LookupsController), nameof(LookupsController.Update));
        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(LookupsController), nameof(LookupsController.Hide));
    }

    [Fact]
    public async Task Admin_can_add_a_value_to_any_lookup()
    {
        await using var db = TestDbContextFactory.Create();
        var controller = As(db, AppRole.Admin);

        var created = ValueOf(await controller.Create(new UpsertLookupValueDto("ShippingCarrier", null, " DHL ", 40, true), default));
        Assert.Equal("DHL", created.Name);
        Assert.Equal("DHL", created.Code);

        Assert.Equal(400, StatusOf(await controller.Create(new UpsertLookupValueDto("State", null, "Atlantis", 30, true), default)));   // a state needs a 2-letter code
        Assert.Equal("AT", ValueOf(await controller.Create(new UpsertLookupValueDto("State", "AT", "Atlantis", 30, true), default)).Code);
        Assert.Equal(400, StatusOf(await controller.Create(new UpsertLookupValueDto("ReturnMethod", null, new string('x', 51), 30, true), default)));
        Assert.Equal(409, StatusOf(await controller.Create(new UpsertLookupValueDto("ShippingCarrier", null, "DHL", 40, true), default)));
    }

    [Fact]
    public async Task Editing_changes_the_name_and_order_but_never_the_code()
    {
        await using var db = TestDbContextFactory.Create();
        await LookupSeeder.EnsureDefaultsAsync(db); // the API seeds the built-in values at startup
        var controller = As(db, AppRole.Admin);
        var status = ValueOf(await controller.GetAll(false, default)).First(l => l.Category == "ShippingCarrier" && l.Code == "Other");

        var updated = ValueOf(await controller.Update(status.Id, new UpsertLookupValueDto("ShippingCarrier", "Hacked", "Misc", 99, true), default));

        Assert.Equal("Misc", updated.Name);
        Assert.Equal(99, updated.SortOrder);
        Assert.Equal("Other", updated.Code);
    }

    [Fact]
    public async Task Deleting_hides_the_value_from_new_selections_but_keeps_the_row()
    {
        await using var db = TestDbContextFactory.Create();
        await LookupSeeder.EnsureDefaultsAsync(db); // the API seeds the built-in values at startup
        var controller = As(db, AppRole.Admin);
        var cat = ValueOf(await controller.GetAll(false, default)).First(l => l.Code == "Ups");

        Assert.Equal(204, StatusOf(await controller.Hide(cat.Id, default)));

        Assert.DoesNotContain(ValueOf(await controller.GetAll(false, default)), l => l.Id == cat.Id);
        var all = ValueOf(await controller.GetAll(true, default));
        Assert.False(all.Single(l => l.Id == cat.Id).IsActive);
        Assert.Equal(1, await db.LookupValues.CountAsync(l => l.Id == cat.Id));
    }

    [Theory]
    [InlineData("ReturnMethod", "FedExShipManager")]
    [InlineData("ReturnMethod", "FedExOnline")]
    [InlineData("ReturnMethod", "Manual")]
    [InlineData("ReturnMethod", "Transferred")]
    public async Task A_value_the_app_depends_on_can_be_renamed_but_not_deleted_or_hidden(string category, string code)
    {
        await using var db = TestDbContextFactory.Create();
        await LookupSeeder.EnsureDefaultsAsync(db);
        var controller = As(db, AppRole.Admin);
        var value = ValueOf(await controller.GetAll(false, default)).Single(l => l.Category == category && l.Code == code);
        Assert.True(value.IsRequired);

        Assert.Equal(409, StatusOf(await controller.Hide(value.Id, default)));
        Assert.Equal(409, StatusOf(await controller.Update(value.Id, new UpsertLookupValueDto(category, null, value.Name, value.SortOrder, false), default)));
        Assert.True((await db.LookupValues.AsNoTracking().SingleAsync(l => l.Id == value.Id)).IsActive);

        var renamed = ValueOf(await controller.Update(value.Id, new UpsertLookupValueDto(category, null, "Renamed", value.SortOrder, true), default));
        Assert.Equal("Renamed", renamed.Name);
        Assert.Equal(code, renamed.Code);
    }

    [Fact]
    public async Task A_required_value_that_was_already_hidden_can_still_be_edited_and_restored()
    {
        await using var db = TestDbContextFactory.Create();
        await LookupSeeder.EnsureDefaultsAsync(db);
        var staff = await db.LookupValues.SingleAsync(l => l.Category == LookupCategory.ReturnMethod && l.Code == "Manual");
        staff.IsActive = false;
        await db.SaveChangesAsync();
        var controller = As(db, AppRole.Admin);

        Assert.False(ValueOf(await controller.Update(staff.Id, new UpsertLookupValueDto("ReturnMethod", null, "Manually shipped", 30, false), default)).IsActive);
        Assert.True(ValueOf(await controller.Update(staff.Id, new UpsertLookupValueDto("ReturnMethod", null, "Manually shipped", 30, true), default)).IsActive);
    }

    [Fact]
    public void Every_value_the_app_depends_on_is_a_built_in_value()
    {
        // A typo in the required list would silently protect nothing.
        var required = LookupDefaults.All.Count(l => LookupDefaults.IsRequiredByApp(l.Category, l.Code));

        Assert.Equal(4, required);
    }
}
