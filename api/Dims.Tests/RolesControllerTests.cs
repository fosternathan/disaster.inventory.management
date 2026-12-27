using Dims.Api.Controllers;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;

namespace Dims.Tests;

public class RolesControllerTests
{
    private static RolesController Controller(Dims.Infrastructure.Persistence.ApplicationDbContext db, AppRole role = AppRole.Admin) =>
        new(db, new TestCurrentUser(role, "boss@x.org"), new SecurityEventLog(db));

    private static async Task<Dims.Infrastructure.Persistence.ApplicationDbContext> Seeded()
    {
        var db = TestDbContextFactory.Create();
        await RoleSeeder.EnsureBuiltInAsync(db);
        return db;
    }

    private static RoleDefinition Role(Dims.Infrastructure.Persistence.ApplicationDbContext db, string name) =>
        db.RoleDefinitions.Single(r => r.Name == name);

    [Fact]
    public async Task The_built_in_roles_are_seeded_with_their_existing_access()
    {
        using var db = await Seeded();

        Assert.Equal(5, db.RoleDefinitions.Count());
        var admin = Role(db, BuiltInRoles.Admin);
        Assert.All(Screens.All, s => Assert.Equal(AccessLevels.Everything, admin.ScreenAccess.Single(a => a.ScreenKey == s.Key).Access));
        Assert.Equal(AccessLevels.Everything, Role(db, BuiltInRoles.FullAccess).ScreenAccess.Single(a => a.ScreenKey == "inventory").Access);
        Assert.Equal(AccessLevels.View, Role(db, BuiltInRoles.Viewer).ScreenAccess.Single(a => a.ScreenKey == "inventory").Access);
        Assert.Equal(AccessLevels.Everything, Role(db, BuiltInRoles.DrUser).ScreenAccess.Single(a => a.ScreenKey == "shipping-receiving").Access);
    }

    [Fact]
    public async Task Seeding_again_adds_nothing_and_keeps_an_edited_role()
    {
        using var db = await Seeded();
        Role(db, BuiltInRoles.Viewer).Description = "Changed by an admin";
        await db.SaveChangesAsync();

        Assert.Equal(0, await RoleSeeder.EnsureBuiltInAsync(db));
        Assert.Equal("Changed by an admin", Role(db, BuiltInRoles.Viewer).Description);
    }

    [Fact]
    public async Task Only_admins_manage_roles()
    {
        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(RolesController), nameof(RolesController.GetAll));
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(RolesController), nameof(RolesController.GetScreens));
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(RolesController), nameof(RolesController.Create));
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(RolesController), nameof(RolesController.Update));
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(RolesController), nameof(RolesController.Delete));
    }

    [Fact]
    public async Task An_admin_can_add_a_role_with_chosen_access()
    {
        using var db = await Seeded();

        var created = Results.ValueOf(await Controller(db).Create(new RolesController.SaveRoleDto("Auditor", "Reads the books",
            new Dictionary<string, string> { ["inventory"] = AccessLevels.View, ["reports"] = "View,Edit" }), default));

        Assert.False(created.IsBuiltIn);
        Assert.Equal(AccessLevels.View, created.Access["inventory"]);
        Assert.Equal("View,Edit", created.Access["reports"]);
        Assert.Equal(AccessLevels.None, created.Access["settings"]);
    }

    [Fact]
    public async Task Role_names_must_be_unique_and_not_reuse_a_built_in_name()
    {
        using var db = await Seeded();

        Assert.Equal(400, Results.StatusOf(await Controller(db).Create(new RolesController.SaveRoleDto("Viewer", "", null), default)));
        Assert.Equal(400, Results.StatusOf(await Controller(db).Create(new RolesController.SaveRoleDto("A", "", null), default)));
        await Controller(db).Create(new RolesController.SaveRoleDto("Auditor", "", null), default);
        Assert.Equal(409, Results.StatusOf(await Controller(db).Create(new RolesController.SaveRoleDto("auditor", "", null), default)));
    }

    [Fact]
    public async Task The_administrator_role_cannot_be_changed_or_deleted()
    {
        using var db = await Seeded();
        var admin = Role(db, BuiltInRoles.Admin);

        Assert.Equal(409, Results.StatusOf(await Controller(db).Update(admin.Id, new RolesController.SaveRoleDto(null, "x", null), default)));
        Assert.Equal(409, Results.StatusOf(await Controller(db).Delete(admin.Id, default)));
    }

    [Fact]
    public async Task Built_in_roles_keep_their_names_but_their_access_can_be_changed()
    {
        using var db = await Seeded();
        var viewer = Role(db, BuiltInRoles.Viewer);

        Assert.Equal(400, Results.StatusOf(await Controller(db).Update(viewer.Id, new RolesController.SaveRoleDto("Watcher", null, null), default)));
        var updated = Results.ValueOf(await Controller(db).Update(viewer.Id,
            new RolesController.SaveRoleDto(null, null, new Dictionary<string, string> { ["settings"] = AccessLevels.View }), default));

        Assert.Equal(AccessLevels.View, updated.Access["settings"]);
        Assert.Equal(BuiltInRoles.Viewer, updated.Name);
    }

    [Fact]
    public async Task An_added_role_can_be_renamed_and_its_access_changed()
    {
        using var db = await Seeded();
        var created = Results.ValueOf(await Controller(db).Create(new RolesController.SaveRoleDto("Auditor", "", null), default));

        var updated = Results.ValueOf(await Controller(db).Update(created.Id,
            new RolesController.SaveRoleDto("Records Auditor", "Checks records", new Dictionary<string, string> { ["logs"] = AccessLevels.View }), default));

        Assert.Equal("Records Auditor", updated.Name);
        Assert.Equal("Checks records", updated.Description);
        Assert.Equal(AccessLevels.View, updated.Access["logs"]);
    }

    [Fact]
    public async Task Access_must_name_a_known_screen_and_a_valid_level()
    {
        using var db = await Seeded();
        var created = Results.ValueOf(await Controller(db).Create(new RolesController.SaveRoleDto("Auditor", "", null), default));

        Assert.Equal(400, Results.StatusOf(await Controller(db).Update(created.Id,
            new RolesController.SaveRoleDto(null, null, new Dictionary<string, string> { ["nope"] = AccessLevels.View }), default)));
        Assert.Equal(400, Results.StatusOf(await Controller(db).Update(created.Id,
            new RolesController.SaveRoleDto(null, null, new Dictionary<string, string> { ["settings"] = "Admin" }), default)));
    }

    [Fact]
    public async Task A_role_can_be_deleted_when_nobody_holds_it_and_not_otherwise()
    {
        using var db = await Seeded();
        var viewer = Role(db, BuiltInRoles.Viewer);
        db.AppUsers.Add(new AppUser { Email = "v@x.org", DisplayName = "V", Role = AppRole.Viewer });
        await db.SaveChangesAsync();

        Assert.Equal(409, Results.StatusOf(await Controller(db).Delete(viewer.Id, default)));

        var added = Results.ValueOf(await Controller(db).Create(new RolesController.SaveRoleDto("Auditor", "", null), default));
        Assert.Equal(204, Results.StatusOf(await Controller(db).Delete(added.Id, default)));
        Assert.DoesNotContain(db.RoleDefinitions, r => r.Name == "Auditor");
    }
}
