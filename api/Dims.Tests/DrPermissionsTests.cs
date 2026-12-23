using Microsoft.EntityFrameworkCore;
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

/// <summary>Per-DR permissions (inventory, shipping, receiving, issuing) and the DR Lead who manages a DR's users (scenarios 78 to 82).</summary>
public class DrPermissionsTests
{
    private const string Email = "dr.user@example.org";

    private static async Task<(ApplicationDbContext Db, int Tornado)> SeededAsync()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        return (db, await db.DisasterResponses.Where(d => d.DrNumber == TornadoDr).Select(d => d.Id).SingleAsync());
    }

    private static async Task SetMemberAsync(ApplicationDbContext db, int dr, Action<DisasterResponseUser> change)
    {
        var member = await db.DisasterResponseUsers.SingleAsync(u => u.DisasterResponseId == dr && u.UserEmail == Email);
        member.IsLead = false;
        change(member);
        await db.SaveChangesAsync();
    }

    private static (InventoryController Inventory, ShipmentsController Shipments, DisasterResponsesController Drs) As(ApplicationDbContext db, AppRole role, string user = Email)
    {
        var current = new TestCurrentUser(role, user);
        var scope = new DrAccessScope(db, current);
        return (new InventoryController(db, scope, current, NullLogger<InventoryController>.Instance),
            new ShipmentsController(db, scope, current, NullLogger<ShipmentsController>.Instance),
            new DisasterResponsesController(db, current, scope));
    }

    private static Task<InventoryItem> LooseItemAsync(ApplicationDbContext db, int dr) => db.InventoryItems
        .Where(i => i.DisasterResponseId == dr && i.Status == ItemStatus.InStock && i.IsActive && i.ParentCaseId == null && !i.ItemType!.IsCase && i.LocationId != null)
        .OrderBy(i => i.Id).FirstAsync();

    [Fact]
    public async Task Scenario_78_without_the_inventory_permission_a_DR_user_can_view_but_not_change_inventory()
    {
        var (db, dr) = await SeededAsync();
        await SetMemberAsync(db, dr, m => m.CanInventory = false);
        var item = await LooseItemAsync(db, dr);
        var inventory = As(db, AppRole.DrUser).Inventory;

        Assert.True(ValueOf(await inventory.GetById(dr, item.Id, default)).Id == item.Id);
        Assert.Equal(403, StatusOf(await inventory.Retire(dr, item.Id, default)));
        Assert.Equal(403, StatusOf(await inventory.Move(dr, item.Id, new MoveItemDto(item.LocationId!.Value), default)));
        Assert.Equal(403, StatusOf(await inventory.Update(dr, item.Id, new UpsertInventoryItemDto(item.ItemNumber, item.ItemTypeId, LocationId: item.LocationId), default)));
        Assert.Equal(403, StatusOf(await inventory.Create(dr, new UpsertInventoryItemDto("PERM-1", item.ItemTypeId, LocationId: item.LocationId), default)));
    }

    [Fact]
    public async Task Scenario_79_shipping_and_receiving_are_separate_permissions()
    {
        var (db, dr) = await SeededAsync();
        await SetMemberAsync(db, dr, m => { m.CanShip = false; });
        var shipments = As(db, AppRole.DrUser).Shipments;
        Assert.Equal(403, StatusOf(await shipments.Ship(dr, 1, null, default)));
        Assert.Equal(403, StatusOf(await shipments.Delete(dr, 1, default)));
        Assert.NotEqual(403, StatusOf(await shipments.Receive(dr, 1, 1, new ReceiveCaseDto([]), default)));

        await SetMemberAsync(db, dr, m => { m.CanShip = true; m.CanReceive = false; });
        Assert.Equal(403, StatusOf(await shipments.Receive(dr, 1, 1, new ReceiveCaseDto([]), default)));
        Assert.NotEqual(403, StatusOf(await shipments.Ship(dr, 99999, null, default)));
    }

    [Fact]
    public async Task Scenario_80_the_DR_Lead_has_every_permission_and_other_roles_are_not_limited_by_them()
    {
        var (db, dr) = await SeededAsync();
        await SetMemberAsync(db, dr, m => { m.CanInventory = false; m.CanShip = false; m.CanReceive = false; m.CanIssue = false; m.IsLead = true; });
        var access = ValueOf(await As(db, AppRole.DrUser).Drs.GetAccess(dr, default));
        Assert.True(access is { Inventory: true, Shipping: true, Receiving: true, Issuing: true, IsLead: true, CanManageUsers: true });

        await SetMemberAsync(db, dr, m => { m.CanInventory = false; m.CanShip = false; m.CanReceive = false; m.CanIssue = false; });
        Assert.True(ValueOf(await As(db, AppRole.DrUser).Drs.GetAccess(dr, default)) is { Inventory: false, Shipping: false, Receiving: false, Issuing: false, CanManageUsers: false });
        Assert.True(ValueOf(await As(db, AppRole.FullAccess, "someone@example.org").Drs.GetAccess(dr, default)) is { Inventory: true, Shipping: true, Receiving: true });
    }

    [Fact]
    public async Task Scenario_81_the_DR_Lead_adds_and_removes_users_and_sets_their_permissions_on_their_own_DR_only()
    {
        var (db, dr) = await SeededAsync(); // the sample DR user is the Lead of the tornado DR
        var lead = As(db, AppRole.DrUser).Drs;

        var saved = ValueOf(await lead.SetUsers(dr, new SetDisasterResponseUsersDto([
            new(Email, IsLead: true), new("New.Person@Example.org", CanInventory: false, CanShip: true, CanReceive: false)]), default));
        var added = saved.Members.Single(m => m.Email == "new.person@example.org");
        Assert.True(added is { IsLead: false, CanInventory: false, CanShip: true, CanReceive: false, CanIssue: true });
        Assert.Equal(2, ValueOf(await lead.GetUsers(dr, default)).Members.Count);

        ValueOf(await lead.SetUsers(dr, new SetDisasterResponseUsersDto([new(Email, IsLead: true)]), default));
        Assert.Single(db.DisasterResponseUsers.Where(u => u.DisasterResponseId == dr));

        // Not the Lead of another DR: it answers 404, the same as one they cannot reach.
        var other = await db.DisasterResponses.Where(d => d.Id != dr).Select(d => d.Id).FirstAsync();
        Assert.Equal(404, StatusOf(await lead.GetUsers(other, default)));
        Assert.Equal(404, StatusOf(await lead.SetUsers(other, new SetDisasterResponseUsersDto([new("x@example.org")]), default)));
    }

    [Fact]
    public async Task Scenario_82_a_user_who_is_not_the_Lead_cannot_manage_users_and_a_Lead_cannot_remove_their_own_lead()
    {
        var (db, dr) = await SeededAsync();
        var lead = As(db, AppRole.DrUser).Drs;

        Assert.Equal(400, StatusOf(await lead.SetUsers(dr, new SetDisasterResponseUsersDto([new(Email)]), default)));
        Assert.Equal(400, StatusOf(await lead.SetUsers(dr, new SetDisasterResponseUsersDto([new("x@example.org", IsLead: true)]), default)));

        await SetMemberAsync(db, dr, _ => { });
        Assert.Equal(403, StatusOf(await lead.GetUsers(dr, default)));
        Assert.Equal(403, StatusOf(await lead.SetUsers(dr, new SetDisasterResponseUsersDto([new(Email)]), default)));
        Assert.Equal(403, StatusOf(await As(db, AppRole.FullAccess, "someone@example.org").Drs.GetUsers(dr, default)));

        // An Admin can always manage a DR's users, including replacing the Lead.
        var admin = As(db, AppRole.Admin, "admin@example.org").Drs;
        var changed = ValueOf(await admin.SetUsers(dr, new SetDisasterResponseUsersDto([new("boss@example.org", IsLead: true)]), default));
        Assert.True(changed.Members.Single().IsLead);
    }
}
