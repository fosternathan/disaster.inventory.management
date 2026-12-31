using System.Net;
using System.Net.Http.Json;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Dims.Tests;

/// <summary>
/// Starts the real API in-process (real authentication, authorization, filters and security log) over an in-memory database and
/// signs in with real session tokens, so the permission rules are proven on the actual request pipeline.
/// </summary>
public sealed class ApiPipelineTests : IClassFixture<ApiPipelineTests.ApiFactory>
{
    public sealed class ApiFactory : WebApplicationFactory<Program>
    {
        private readonly string _database = "pipeline-" + Guid.NewGuid().ToString("N");

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing");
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

    private readonly ApiFactory _factory;

    public ApiPipelineTests(ApiFactory factory)
    {
        _factory = factory;
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        if (db.UserSessions.Any()) return;
        foreach (var role in new[] { AppRole.Admin, AppRole.FullAccess, AppRole.Viewer })
        {
            var user = new AppUser { Email = $"pipeline-{role}@example.org".ToLowerInvariant(), DisplayName = role.ToString(), Role = role, SignInMethod = SignInMethod.Email };
            db.AppUsers.Add(user);
            db.UserSessions.Add(new UserSession
            {
                AppUser = user,
                TokenHash = EmailSignInService.HashToken(Token(role)),
                CreatedAtUtc = DateTime.UtcNow,
                ExpiresAtUtc = DateTime.UtcNow.AddHours(1),
            });
        }
        db.SaveChanges();
    }

    private static string Token(AppRole role) => EmailSignInService.TokenPrefix + "pipeline-test-" + role;

    private HttpClient As(AppRole? role, AppRole? actingAs = null)
    {
        var client = _factory.CreateClient();
        if (role is { } r) client.DefaultRequestHeaders.Authorization = new("Bearer", Token(r));
        if (actingAs is { } a) client.DefaultRequestHeaders.Add("X-Role-Override", a.ToString());
        return client;
    }

    private static readonly object EmptyBody = new { };

    [Fact]
    public async Task Someone_who_is_not_signed_in_gets_401()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await As(null).PostAsJsonAsync("/api/disaster-responses", EmptyBody)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await As(null).GetAsync("/api/disaster-responses")).StatusCode);
    }

    [Fact]
    public async Task A_viewer_can_read_but_is_refused_a_write_before_the_body_is_even_validated()
    {
        Assert.Equal(HttpStatusCode.OK, (await As(AppRole.Viewer).GetAsync("/api/disaster-responses")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.Viewer).PostAsJsonAsync("/api/disaster-responses", EmptyBody)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.Viewer).DeleteAsync("/api/disaster-responses/1")).StatusCode);
    }

    [Fact]
    public async Task Full_access_may_read_but_not_administer()
    {
        Assert.Equal(HttpStatusCode.OK, (await As(AppRole.FullAccess).GetAsync("/api/disaster-responses")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.FullAccess).DeleteAsync("/api/disaster-responses/999")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.FullAccess).GetAsync("/api/settings")).StatusCode);
    }

    [Theory]
    [InlineData(7, HttpStatusCode.OK)]
    [InlineData(9, HttpStatusCode.Unauthorized)]
    public async Task A_sign_in_once_given_30_days_ends_after_8_hours_like_any_other(int hoursOld, HttpStatusCode expected)
    {
        var token = EmailSignInService.TokenPrefix + "pipeline-test-30-days-" + hoursOld;
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            var created = DateTime.UtcNow.AddHours(-hoursOld);
            db.UserSessions.Add(new UserSession
            {
                AppUser = db.AppUsers.First(u => u.Role == AppRole.Viewer),
                TokenHash = EmailSignInService.HashToken(token),
                CreatedAtUtc = created,
                ExpiresAtUtc = created.AddDays(30),
            });
            db.SaveChanges();
        }
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", token);

        Assert.Equal(expected, (await client.GetAsync("/api/me")).StatusCode);
    }

    [Fact]
    public async Task An_admin_passes_the_admin_policy()
    {
        Assert.Equal(HttpStatusCode.OK, (await As(AppRole.Admin).GetAsync("/api/settings")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await As(AppRole.Admin).DeleteAsync("/api/disaster-responses/999")).StatusCode);
    }

    [Fact]
    public async Task An_admin_acting_as_a_viewer_is_held_to_that_role()
    {
        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.Admin, AppRole.Viewer).PostAsJsonAsync("/api/disaster-responses", EmptyBody)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.Admin, AppRole.FullAccess).GetAsync("/api/settings")).StatusCode);
    }

    [Fact]
    public async Task A_refused_request_is_written_to_the_security_log()
    {
        await As(AppRole.Viewer).PostAsJsonAsync("/api/disaster-responses", EmptyBody);

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        Assert.Contains(db.SecurityLog.AsNoTracking().ToList(),
            e => e.EventType == SecurityEvents.AccessDenied && e.Detail!.Contains("POST /api/disaster-responses (403)"));
    }

    [Fact]
    public async Task A_scoped_user_reaches_only_the_endpoints_marked_for_them()
    {
        Assert.Equal(HttpStatusCode.OK, (await As(AppRole.Admin, AppRole.DrUser).GetAsync("/api/disaster-responses")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.Admin, AppRole.DrUser).GetAsync("/api/lookups")).StatusCode);
    }

    [Fact]
    public async Task A_list_that_has_not_changed_answers_304_to_its_own_etag_and_a_change_answers_200()
    {
        var first = await As(AppRole.Viewer).GetAsync("/api/disaster-responses");
        var etag = first.Headers.ETag!.Tag;

        var again = As(AppRole.Viewer);
        again.DefaultRequestHeaders.IfNoneMatch.ParseAdd(etag);
        Assert.Equal(HttpStatusCode.NotModified, (await again.GetAsync("/api/disaster-responses")).StatusCode);

        var stale = As(AppRole.Viewer);
        stale.DefaultRequestHeaders.IfNoneMatch.ParseAdd("\"something-else\"");
        Assert.Equal(HttpStatusCode.OK, (await stale.GetAsync("/api/disaster-responses")).StatusCode);
    }
}
