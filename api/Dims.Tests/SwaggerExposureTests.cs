using System.Net;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Dims.Tests;

/// <summary>The API explorer lists every route and parameter, so it is only served in Development, not in the shared Test environment.</summary>
public class SwaggerExposureTests
{
    private sealed class EnvironmentFactory(string environment) : WebApplicationFactory<Program>
    {
        private readonly string _database = "swagger-" + Guid.NewGuid().ToString("N");

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment(environment);
            builder.UseSetting("Database:ApplyMigrationsOnStartup", "false"); // Development turns migrations on; this runs over the in-memory database
            builder.ConfigureServices(services =>
            {
                foreach (var d in services.Where(d =>
                             d.ServiceType == typeof(ApplicationDbContext)
                             || d.ServiceType == typeof(DbContextOptions<ApplicationDbContext>)
                             || d.ServiceType == typeof(DbContextOptions)
                             || (d.ServiceType.IsGenericType && d.ServiceType.GenericTypeArguments.Contains(typeof(ApplicationDbContext)))).ToList())
                    services.Remove(d);
                services.AddDbContext<ApplicationDbContext>(o => o.UseInMemoryDatabase(_database));
            });
        }
    }

    [Theory]
    [InlineData("Development", true)]
    [InlineData("Test", false)]
    [InlineData("Production", false)]
    public async Task The_API_explorer_is_only_served_in_Development(string environment, bool served)
    {
        await using var factory = new EnvironmentFactory(environment);
        using var client = factory.CreateClient();

        var response = await client.GetAsync("/swagger/v1/swagger.json");

        // Anywhere else the path is not mapped, so the sign-in requirement answers it (401) rather than the document.
        Assert.Equal(served, response.StatusCode == HttpStatusCode.OK);
    }
}
