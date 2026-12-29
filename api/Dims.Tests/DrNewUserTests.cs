using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

namespace Dims.Tests;

// Scenario 154 in docs/test-scenarios.md.
public class DrNewUserTests
{
    [Fact]
    public async Task Scenario_154_an_admin_creates_a_DR_user_while_adding_them_and_a_lead_cannot()
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var dr = await db.DisasterResponses.Where(d => d.DrNumber == SeedScenarios.TornadoDr).Select(d => d.Id).SingleAsync();
        var lead = await db.DisasterResponseUsers.Where(u => u.DisasterResponseId == dr && u.IsLead).Select(u => u.UserEmail).SingleAsync();
        var members = new SetDisasterResponseUsersDto([new SetDrMemberDto(lead, IsLead: true), new SetDrMemberDto("nia@example.org", Name: "Nia New")]);
        DisasterResponsesController For(TestCurrentUser user) => new(db, user, new DrAccessScope(db, user));

        await For(new TestCurrentUser(AppRole.DrUser, lead)).SetUsers(dr, members, default);
        Assert.False(await db.AppUsers.AnyAsync(u => u.Email == "nia@example.org"));

        var saved = (await For(new TestCurrentUser(AppRole.Admin)).SetUsers(dr, members, default)).Value!;

        var account = await db.AppUsers.SingleAsync(u => u.Email == "nia@example.org");
        Assert.Equal(("Nia New", AppRole.DrUser), (account.DisplayName, account.Role));
        Assert.Equal("Nia New", saved.Members.Single(m => m.Email == account.Email).Name);
        Assert.All((await For(new TestCurrentUser(AppRole.Admin)).GetUsers(dr, default)).Value!.Members, m => Assert.NotEmpty(m.Name));
    }
}
