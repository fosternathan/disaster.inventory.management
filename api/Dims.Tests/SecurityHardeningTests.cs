using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using System.Threading.RateLimiting;
using Dims.Api.Auth;
using Dims.Api.Controllers;
using Dims.Api.Services;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using static Dims.Tests.Results;

namespace Dims.Tests;

public class SecretProtectorTests
{
    private static DataProtectionSecretProtector NewProtector(IDataProtectionProvider? provider = null) =>
        new(provider ?? new EphemeralDataProtectionProvider(), NullLogger<DataProtectionSecretProtector>.Instance);

    [Fact]
    public void A_protected_value_is_prefixed_hides_the_secret_and_round_trips()
    {
        var protector = NewProtector();

        var stored = protector.Protect("s3cret-password");

        Assert.StartsWith(SecretValue.Prefix, stored);
        Assert.DoesNotContain("s3cret-password", stored);
        Assert.Equal("s3cret-password", protector.Unprotect(stored));
    }

    [Fact]
    public void Protecting_twice_does_not_double_encrypt_and_empty_stays_empty()
    {
        var protector = NewProtector();
        var once = protector.Protect("abc");

        Assert.Equal(once, protector.Protect(once));
        Assert.Equal(string.Empty, protector.Protect(string.Empty));
        Assert.Equal(string.Empty, protector.Unprotect(string.Empty));
    }

    [Fact]
    public void A_legacy_plain_text_value_is_returned_as_is()
    {
        Assert.Equal("old-plain-password", NewProtector().Unprotect("old-plain-password"));
    }

    [Fact]
    public void A_value_that_cannot_be_decrypted_reads_as_not_set()
    {
        var stored = NewProtector().Protect("abc");

        // A different key ring (for example the original one was lost) cannot read it.
        Assert.Equal(string.Empty, NewProtector().Unprotect(stored));
    }
}

public class RateLimitingTests
{
    private static HttpContext Context(string? user, string ip = "10.0.0.1")
    {
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = System.Net.IPAddress.Parse(ip);
        if (user is not null)
            context.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("preferred_username", user)], "test"));
        return context;
    }

    [Fact]
    public void Requests_count_against_the_signed_in_user_otherwise_the_address()
    {
        Assert.Equal("user:a@x.org", RateLimiting.KeyFor(Context("A@X.org")));
        Assert.Equal(RateLimiting.KeyFor(Context("a@x.org", "10.0.0.1")), RateLimiting.KeyFor(Context("A@x.org", "10.0.0.2")));
        Assert.Equal("ip:10.0.0.1", RateLimiting.KeyFor(Context(null)));
    }

    [Fact]
    public void The_global_limiter_rejects_requests_over_the_configured_limit_per_user()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["RateLimiting:RequestsPerMinute"] = "2" }).Build();
        var services = new ServiceCollection().AddDimsRateLimiting(config).BuildServiceProvider();
        var limiter = services.GetRequiredService<IOptions<RateLimiterOptions>>().Value.GlobalLimiter!;

        using var first = limiter.AttemptAcquire(Context("a@x.org"));
        using var second = limiter.AttemptAcquire(Context("a@x.org"));
        using var third = limiter.AttemptAcquire(Context("a@x.org"));
        using var otherUser = limiter.AttemptAcquire(Context("b@x.org"));

        Assert.True(first.IsAcquired);
        Assert.True(second.IsAcquired);
        Assert.False(third.IsAcquired);
        Assert.True(otherUser.IsAcquired); // one user's burst does not use up another's allowance
    }
}


public class BootstrapAdminConfigurationTests
{
    [Fact]
    public async Task A_configured_bootstrap_admin_replaces_the_built_in_address()
    {
        await using var db = TestDbContextFactory.Create();

        Assert.True(await BootstrapAdmin.EnsureAsync(db, " First.Admin@contoso.org "));

        var admin = db.AppUsers.Single();
        Assert.Equal("first.admin@contoso.org", admin.Email);
        Assert.Equal(AppRole.Admin, admin.Role);
    }

    [Fact]
    public async Task A_blank_configured_address_falls_back_to_the_built_in_one()
    {
        await using var db = TestDbContextFactory.Create();

        Assert.True(await BootstrapAdmin.EnsureAsync(db, "  "));

        Assert.Equal(BootstrapAdmin.Email, db.AppUsers.Single().Email);
    }
}
