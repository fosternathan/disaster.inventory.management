using Dims.Api.Controllers;
using Dims.Application.Abstractions;
using Dims.Infrastructure.Persistence;

namespace Dims.Tests;

/// <summary>
/// Controllers and services outside Infrastructure ask for <see cref="IApplicationDbContext"/>, not the concrete EF context, so they can be
/// tested against a fake and the context stays an Infrastructure detail. The seeding controller (and the seeders' private helpers) are the exceptions: they drive the concrete context.
/// </summary>
public class DbContextDependencyTests
{
    [Fact]
    public void Nothing_in_the_api_or_its_services_takes_the_concrete_context()
    {
        var assemblies = new[] { typeof(DisasterResponsesController).Assembly, typeof(Dims.Infrastructure.Services.DrAccessScope).Assembly };
        var offenders = assemblies.SelectMany(a => a.GetTypes())
            .Where(t => t.IsClass && !t.IsAbstract && t != typeof(TestDataController) && t != typeof(ApplicationDbContext) && !t.FullName!.Contains("Seeder+") && !t.Name.Contains('<'))
            .Where(t => t.GetConstructors().Any(c => c.GetParameters().Any(p => p.ParameterType == typeof(ApplicationDbContext))))
            .Select(t => t.FullName)
            .ToList();

        Assert.Empty(offenders);
    }

    [Fact]
    public void The_interface_exposes_every_table_the_context_has()
    {
        var contextTables = typeof(ApplicationDbContext).GetProperties()
            .Where(p => p.PropertyType.IsGenericType && p.PropertyType.GetGenericTypeDefinition() == typeof(Microsoft.EntityFrameworkCore.DbSet<>))
            .Select(p => p.Name).ToHashSet();
        var interfaceTables = typeof(IApplicationDbContext).GetProperties().Select(p => p.Name).ToHashSet();

        Assert.Empty(contextTables.Except(interfaceTables));
    }
}
