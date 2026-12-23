using Dims.Infrastructure.Services;
using Microsoft.Extensions.Configuration;
using Dims.Api.Controllers;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Services;

namespace Dims.Tests;

public class UsersControllerTests
{
    private static UsersController Controller(Dims.Infrastructure.Persistence.ApplicationDbContext db, AppRole role = AppRole.Admin, string name = "boss@x.org") =>
        new(db, new TestCurrentUser(role, name), new SecurityEventLog(db), new Microsoft.Extensions.Configuration.ConfigurationBuilder().Build());

    private static EmailSignInService SignIn(Dims.Infrastructure.Persistence.ApplicationDbContext db, CapturingEmailSender sender) =>
        new(db, sender, new Microsoft.Extensions.Configuration.ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Email:FromAddress"] = "noreply@example.org" }).Build(),
            new RoleOverrideTests.Env("Test"), Microsoft.Extensions.Logging.Abstractions.NullLogger<EmailSignInService>.Instance, new SecurityEventLog(db));

    private static UsersController.CreateUserDto Dto(string email = "new@x.org", string role = "Viewer", bool invite = false) =>
        new(email, "New Person", role, true, invite);

    [Theory]
    [InlineData(AppRole.FullAccess)]
    [InlineData(AppRole.Viewer)]
    [InlineData(AppRole.DrUser)]
    public async Task Only_admins_manage_users(AppRole role)
    {
        await PolicyAssert.Forbids(role, typeof(UsersController), nameof(UsersController.GetAll));
        await PolicyAssert.Forbids(role, typeof(UsersController), nameof(UsersController.Create));
        await PolicyAssert.Forbids(role, typeof(UsersController), nameof(UsersController.Update));
        await PolicyAssert.Forbids(role, typeof(UsersController), nameof(UsersController.Delete));
    }

    [Fact]
    public async Task Adding_a_user_with_an_invitation_emails_them()
    {
        using var db = TestDbContextFactory.Create();
        var sender = new CapturingEmailSender();
        var result = await Controller(db).Create(Dto(invite: true), SignIn(db, sender), CancellationToken.None);

        Assert.Equal(201, Results.StatusOf(result));
        Assert.True(Results.ValueOf(result).InvitationSent);
        Assert.Equal("new@x.org", sender.Sent.Single().To);
    }

    [Fact]
    public async Task Adding_a_user_without_an_invitation_sends_nothing()
    {
        using var db = TestDbContextFactory.Create();
        var sender = new CapturingEmailSender();
        var result = await Controller(db).Create(Dto(invite: false), SignIn(db, sender), CancellationToken.None);

        Assert.Equal(201, Results.StatusOf(result));
        Assert.Null(Results.ValueOf(result).InvitationSent);
        Assert.Empty(sender.Sent);
    }

    [Fact]
    public async Task A_failed_invitation_still_adds_the_user_and_says_so()
    {
        using var db = TestDbContextFactory.Create();
        var sender = new CapturingEmailSender { Fail = true };
        var result = await Controller(db).Create(Dto(invite: true), SignIn(db, sender), CancellationToken.None);

        Assert.Equal(201, Results.StatusOf(result));
        Assert.False(Results.ValueOf(result).InvitationSent);
        Assert.Single(db.AppUsers.ToList());
    }

    [Fact]
    public async Task Duplicate_emails_and_unknown_roles_are_refused()
    {
        using var db = TestDbContextFactory.Create();
        var sender = new CapturingEmailSender();
        var controller = Controller(db);
        await controller.Create(Dto("dup@x.org"), SignIn(db, sender), CancellationToken.None);

        Assert.Equal(409, Results.StatusOf(await controller.Create(Dto("DUP@x.org"), SignIn(db, sender), CancellationToken.None)));
        Assert.Equal(400, Results.StatusOf(await controller.Create(Dto("other@x.org", "SuperUser"), SignIn(db, sender), CancellationToken.None)));
    }

    [Fact]
    public async Task An_admin_cannot_remove_their_own_access()
    {
        using var db = TestDbContextFactory.Create();
        var me = new AppUser { Email = "boss@x.org", DisplayName = "Boss", Role = AppRole.Admin };
        var other = new AppUser { Email = "other@x.org", DisplayName = "Other", Role = AppRole.Admin };
        db.AppUsers.AddRange(me, other);
        await db.SaveChangesAsync();

        var result = await Controller(db, AppRole.Admin, "boss@x.org").Update(me.Id,
            new UsersController.UpdateUserDto("Boss", "Viewer", true), CancellationToken.None);
        Assert.Equal(409, Results.StatusOf(result));
    }

    [Fact]
    public async Task The_last_active_administrator_cannot_be_removed()
    {
        using var db = TestDbContextFactory.Create();
        var only = new AppUser { Email = "only@x.org", DisplayName = "Only", Role = AppRole.Admin };
        db.AppUsers.Add(only);
        await db.SaveChangesAsync();

        var result = await Controller(db, AppRole.Admin, "someone@x.org").Delete(only.Id, CancellationToken.None);
        Assert.Equal(409, Results.StatusOf(result));
    }

    [Fact]
    public async Task A_role_change_and_deactivation_apply_to_other_users()
    {
        using var db = TestDbContextFactory.Create();
        var admin = new AppUser { Email = "a@x.org", DisplayName = "A", Role = AppRole.Admin };
        var person = new AppUser { Email = "p@x.org", DisplayName = "P", Role = AppRole.Viewer };
        db.AppUsers.AddRange(admin, person);
        await db.SaveChangesAsync();
        var controller = Controller(db, AppRole.Admin, "a@x.org");

        var updated = await controller.Update(person.Id, new UsersController.UpdateUserDto("P", "FullAccess", false), CancellationToken.None);
        Assert.Equal("FullAccess", Results.ValueOf(updated).Role);
        Assert.False(Results.ValueOf(updated).IsActive);
    }
}
