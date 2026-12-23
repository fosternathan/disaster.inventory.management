using Dims.Api.Controllers;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;

namespace Dims.Tests;

public class UserPreferencesControllerTests
{
    private static UserPreferencesController As(ApplicationDbContext db, string user, AppRole role = AppRole.Viewer) => new(db, new TestCurrentUser(role, user));

    [Fact]
    public async Task A_saved_preference_comes_back_and_a_second_save_replaces_it()
    {
        await using var db = TestDbContextFactory.Create();
        var me = As(db, "Pat@Example.org");

        Assert.IsType<NoContentResult>(await me.Put("theme", new("\"dark\"")));
        Assert.IsType<NoContentResult>(await me.Put("theme", new("\"light\"")));

        var all = await As(db, "pat@example.org").Get(); // user names are case-insensitive
        Assert.Equal("\"light\"", Assert.Single(all).Value);
        Assert.Equal("theme", Assert.Single(all).Key);
    }

    [Fact]
    public async Task Preferences_are_private_to_each_user()
    {
        await using var db = TestDbContextFactory.Create();
        await As(db, "a@example.org").Put("grid:hotels", new("{\"x\":1}"));
        await As(db, "b@example.org").Put("grid:hotels", new("{\"x\":2}"));

        Assert.Equal("{\"x\":1}", (await As(db, "a@example.org").Get())["grid:hotels"]);
        await As(db, "b@example.org").DeleteAll();
        Assert.Empty(await As(db, "b@example.org").Get());
        Assert.Single(await As(db, "a@example.org").Get());
    }

    [Fact]
    public async Task Delete_forgets_one_preference_and_DeleteAll_resets_everything()
    {
        await using var db = TestDbContextFactory.Create();
        var me = As(db, "pat@example.org", AppRole.DrUser);
        await me.Put("theme", new("\"dark\""));
        await me.Put("navOpen", new("false"));
        await me.Put("grid:clients", new("{}"));

        Assert.IsType<NoContentResult>(await me.Delete("theme"));
        Assert.IsType<NoContentResult>(await me.Delete("never-saved"));
        Assert.Equal(2, (await me.Get()).Count);

        Assert.IsType<NoContentResult>(await me.DeleteAll());
        Assert.Empty(await me.Get());
    }

    [Theory]
    [InlineData("bad key!", "{}")]
    [InlineData("theme", "not json")]
    [InlineData("theme", "")]
    public async Task Invalid_keys_and_values_are_rejected(string key, string value)
    {
        await using var db = TestDbContextFactory.Create();
        Assert.IsType<BadRequestObjectResult>(await As(db, "pat@example.org").Put(key, new(value)));
    }

    [Fact]
    public async Task Oversized_values_are_rejected()
    {
        await using var db = TestDbContextFactory.Create();
        var big = "\"" + new string('x', UserPreferencesController.MaxValueLength) + "\"";
        Assert.IsType<BadRequestObjectResult>(await As(db, "pat@example.org").Put("theme", new(big)));
    }
}
