using Dims.Application.Abstractions;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Testcontainers.MsSql;

namespace Dims.Tests.SqlServer;

/// <summary>
/// One real SQL Server container for the whole run. Each test gets its own freshly migrated database, so tests never see each other's rows
/// and the migrations themselves are exercised every time. Needs Docker; the in-memory suite in Dims.Tests does not.
/// </summary>
public sealed class SqlServerFixture : IAsyncLifetime
{
    private readonly MsSqlContainer _container = new MsSqlBuilder("mcr.microsoft.com/mssql/server:2022-latest").Build();

    public Task InitializeAsync() => _container.StartAsync();

    public Task DisposeAsync() => _container.DisposeAsync().AsTask();

    /// <summary>A new, fully migrated database with the built-in lookup values seeded, the way the API leaves it at startup.</summary>
    public async Task<ApplicationDbContext> CreateDatabaseAsync(AppRole role = AppRole.Admin)
    {
        var db = NewDatabase(role);
        await db.Database.MigrateAsync();
        await LookupSeeder.EnsureDefaultsAsync(db);
        return db;
    }

    /// <summary>A context on a database that does not exist yet, for a test that migrates it step by step.</summary>
    public ApplicationDbContext NewDatabase(AppRole role = AppRole.Admin)
    {
        var connectionString = new Microsoft.Data.SqlClient.SqlConnectionStringBuilder(_container.GetConnectionString())
        {
            InitialCatalog = "t" + Guid.NewGuid().ToString("N"),
        }.ConnectionString;
        return NewContext(connectionString, role);
    }

    /// <summary>A second context on the same database, for racing two editors.</summary>
    public static ApplicationDbContext Another(ApplicationDbContext db, AppRole role = AppRole.Admin) =>
        NewContext(db.Database.GetConnectionString()!, role);

    private static ApplicationDbContext NewContext(string connectionString, AppRole role) =>
        new(new DbContextOptionsBuilder<ApplicationDbContext>().UseSqlServer(connectionString).Options, new TestCurrentUser(role));
}

[CollectionDefinition(Name)]
public sealed class SqlServerCollection : ICollectionFixture<SqlServerFixture>
{
    public const string Name = "SQL Server";
}
