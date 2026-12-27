using Dims.Api.Controllers;
using Dims.Application.Branding;
using Microsoft.AspNetCore.Mvc;

namespace Dims.Tests;

// Scenarios 196 and 197 in docs/test-scenarios.md.
public class CustomizationTests
{
    [Fact]
    public async Task Scenario_196_names_and_colour_are_saved_and_read_back()
    {
        var db = TestDbContextFactory.Create();
        var branding = new BrandingController(db);

        await branding.Customize(new Customization(" County Gear ", "Gear", "#0F766E",
            new() { ["/inventory"] = "Gear", ["/counts"] = " " }, [new("Case", "Kit"), new("", "")]), default);
        var read = (await branding.Get(default)).Value!;

        Assert.Equal("County Gear", read.AppName);
        Assert.Equal("#0f766e", read.Color);
        Assert.Equal("Gear", Assert.Single(read.Menu!).Value);
        Assert.Equal("Kit", Assert.Single(read.Terms!).To);
        Assert.Equal("County Gear", (await Customization.ReadAsync(db, default)).Name);
    }

    [Theory]
    [InlineData("red", "written like")]
    [InlineData("#ffff99", "too light")]
    public async Task Scenario_197_a_colour_that_cannot_be_read_is_refused(string color, string says)
    {
        var db = TestDbContextFactory.Create();

        var result = await new BrandingController(db).Customize(new Customization(Color: color), default);

        Assert.Contains(says, Assert.IsType<BadRequestObjectResult>(result.Result).Value!.ToString());
        Assert.Equal(Customization.DefaultName, (await Customization.ReadAsync(db, default)).Name);
    }
}
