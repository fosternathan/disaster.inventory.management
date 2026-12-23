using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.Extensions.Hosting.Internal;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Hosting;

namespace Dims.Tests;

public class TestDataControllerTests
{
    private static TestDataController Controller(ApplicationDbContext db, AppRole role = AppRole.Admin, string env = "Test")
        => new(db, new TestCurrentUser(role), new HostingEnvironment { EnvironmentName = env, ApplicationName = "Dims.Api" });

    [Theory]
    [InlineData("Production")]
    [InlineData("Staging")]
    public async Task Every_endpoint_is_not_found_outside_development_and_test(string env)
    {
        await using var db = TestDbContextFactory.Create();
        Seed.DisasterResponse(db);
        var controller = Controller(db, env: env);

        Assert.Equal(404, Results.StatusOf(controller.GetActions().Result));
        Assert.Equal(404, Results.StatusOf((await controller.ResetToTestData(default)).Result));
        Assert.Equal(404, Results.StatusOf((await controller.ResetToTrainingData(new TrainingDataRequestDto(3), default)).Result));
        Assert.Equal(1, await db.DisasterResponses.CountAsync());
    }

    [Theory]
    [InlineData(AppRole.FullAccess)]
    [InlineData(AppRole.Viewer)]
    public async Task Every_endpoint_is_forbidden_for_non_admins(AppRole role)
    {
        await using var db = TestDbContextFactory.Create();
        Seed.DisasterResponse(db);
        var controller = Controller(db, role);

        Assert.Equal(403, Results.StatusOf(controller.GetActions().Result));
        Assert.Equal(403, Results.StatusOf((await controller.ResetToTestData(default)).Result));
        Assert.Equal(403, Results.StatusOf((await controller.ResetToTrainingData(new TrainingDataRequestDto(3), default)).Result));
        Assert.Equal(1, await db.DisasterResponses.CountAsync());
    }

    [Theory]
    [InlineData("Development")]
    [InlineData("Test")]
    public void Admin_gets_both_actions_with_descriptions_in_development_and_test(string env)
    {
        using var db = TestDbContextFactory.Create();

        var actions = Results.ValueOf(Controller(db, env: env).GetActions()).ToList();

        Assert.Equal(["test", "training"], actions.Select(a => a.Key));
        Assert.All(actions, a => Assert.False(string.IsNullOrWhiteSpace(a.Description)));
        Assert.True(actions.Single(a => a.Key == "training").RequiresCount);
    }

    [Fact]
    public async Task Reset_to_test_data_replaces_existing_data_with_the_sample_set()
    {
        await using var db = TestDbContextFactory.Create();
        Seed.DisasterResponse(db, "555-30");

        await Controller(db).ResetToTestData(default);

        Assert.False(await db.DisasterResponses.AnyAsync(d => d.DrNumber == "555-30"));
        Assert.Equal(3, await db.DisasterResponses.CountAsync());
    }

    [Fact]
    public async Task Reset_to_training_data_replaces_existing_data_with_the_requested_number_of_drs()
    {
        await using var db = TestDbContextFactory.Create();
        Seed.DisasterResponse(db, "555-30");

        var result = await Controller(db).ResetToTrainingData(new TrainingDataRequestDto(2), default);

        Assert.Contains("2", Results.ValueOf(result).Message);
        Assert.Equal(2, await db.DisasterResponses.CountAsync());
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(TestDataController.MaxTrainingDisasterResponses + 1)]
    public async Task Reset_to_training_data_rejects_an_out_of_range_count_without_clearing(int count)
    {
        await using var db = TestDbContextFactory.Create();
        Seed.DisasterResponse(db);

        var result = await Controller(db).ResetToTrainingData(new TrainingDataRequestDto(count), default);

        Assert.Equal(400, Results.StatusOf(result));
        Assert.Equal(1, await db.DisasterResponses.CountAsync());
    }
}
