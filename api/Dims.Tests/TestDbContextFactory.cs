using Dims.Application.Abstractions;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Dims.Tests;

internal static class TestDbContextFactory
{
    /// <summary>A fresh, isolated in-memory database. The context's audit stamps use <paramref name="role"/>'s test user.</summary>
    public static ApplicationDbContext Create(AppRole role = AppRole.Admin)
    {
        var db = new ApplicationDbContext(
            new DbContextOptionsBuilder<ApplicationDbContext>()
                .UseInMemoryDatabase(Guid.NewGuid().ToString())
                .Options,
            new TestCurrentUser(role));
        // The API seeds the built-in lookup values at startup, and saves are validated against them.
        LookupSeeder.EnsureDefaultsAsync(db).GetAwaiter().GetResult();
        return db;
    }
}

/// <summary>Stand-in for the request's user; pass to controllers to exercise role checks.</summary>
internal sealed class TestCurrentUser(AppRole role = AppRole.Admin, string userName = "unit-test", bool? actualAdmin = null, bool? drOnly = null) : ICurrentUserService
{
    public string UserName { get; } = userName;
    public AppRole Role { get; } = role;
    /// <summary>True when the real person is an Admin acting as <see cref="Role"/> (the role switcher); defaults to the role being Admin.</summary>
    public bool ActualAdmin { get; } = actualAdmin ?? role == AppRole.Admin;
    public bool DrOnly { get; } = drOnly ?? role == AppRole.DrUser;
}
