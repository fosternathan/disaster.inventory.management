using System.Reflection;
using System.Security.Claims;
using Dims.Api.Auth;
using Dims.Application.Abstractions;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http;

namespace Dims.Tests;

public class EntraAuthTests
{
    private static ClaimsPrincipal User(string email, params string[] groups) =>
        new(new ClaimsIdentity(
            groups.Select(g => new Claim("groups", g)).Append(new Claim("preferred_username", email)), "test"));

    private static AppUser Person(string email, AppRole role, bool active = true) =>
        new() { Email = email, DisplayName = email, Role = role, IsActive = active, SignInMethod = SignInMethod.Either };

    [Fact]
    public void A_user_on_the_Users_page_gets_that_role_whatever_the_case_of_the_sign_in_name() =>
        Assert.Equal(AppRole.FullAccess, AppRoleClaimsTransformation.Resolve(
            User("OTHER@contoso.org"), [Person("other@contoso.org", AppRole.FullAccess)]));

    [Fact]
    public void A_deactivated_user_is_refused_even_when_a_groups_claim_is_present() =>
        Assert.Null(AppRoleClaimsTransformation.Resolve(
            User("a@x.org", "44444444-4444-4444-4444-444444444444"), [Person("a@x.org", AppRole.Viewer, active: false)]));

    [Fact]
    public void An_unverified_email_claim_never_grants_access()
    {
        var spoofed = new ClaimsPrincipal(new ClaimsIdentity(
            [new Claim("email", "boss@contoso.org"), new Claim(ClaimTypes.Email, "boss@contoso.org")], "test"));
        Assert.Null(AppRoleClaimsTransformation.Resolve(spoofed, [Person("boss@contoso.org", AppRole.Admin)]));
    }

    [Fact]
    public void A_group_membership_alone_grants_no_role() =>
        Assert.Null(AppRoleClaimsTransformation.Resolve(User("a@x.org", "44444444-4444-4444-4444-444444444444"), []));

    [Fact]
    public void Unlisted_users_get_no_role() =>
        Assert.Null(AppRoleClaimsTransformation.Resolve(User("a@x.org", "33333333-3333-3333-3333-333333333333"), []));

    [Fact]
    public void Dr_user_cannot_edit_or_administer()
    {
        var user = new TestCurrentUser(AppRole.DrUser);
        Assert.False(((ICurrentUserService)user).CanEdit);
        Assert.False(((ICurrentUserService)user).IsAdmin);
    }

    [Fact]
    public void Dr_user_filter_denies_everything_not_marked_allowed()
    {
        static Microsoft.AspNetCore.Mvc.Filters.ActionExecutingContext Ctx(System.Reflection.MethodInfo m, Type controller) =>
            new(new Microsoft.AspNetCore.Mvc.ActionContext(new DefaultHttpContext(), new Microsoft.AspNetCore.Routing.RouteData(),
                    new Microsoft.AspNetCore.Mvc.Controllers.ControllerActionDescriptor { MethodInfo = m, ControllerTypeInfo = controller.GetTypeInfo() }),
                [], new Dictionary<string, object?>(), new object());

        var denied = typeof(Dims.Api.Controllers.LookupsController).GetMethods().First(m => m.Name == "GetAll");
        var allowed = typeof(Dims.Api.Controllers.MeController).GetMethod("Get")!;

        var ctx = Ctx(denied, typeof(Dims.Api.Controllers.LookupsController));
        new DrUserAccessFilter(new TestCurrentUser(AppRole.DrUser)).OnActionExecuting(ctx);
        Assert.Equal(403, ((Microsoft.AspNetCore.Mvc.StatusCodeResult)ctx.Result!).StatusCode);

        var ok = Ctx(allowed, typeof(Dims.Api.Controllers.MeController));
        new DrUserAccessFilter(new TestCurrentUser(AppRole.DrUser)).OnActionExecuting(ok);
        Assert.Null(ok.Result);

        var staff = Ctx(denied, typeof(Dims.Api.Controllers.LookupsController));
        new DrUserAccessFilter(new TestCurrentUser(AppRole.Viewer)).OnActionExecuting(staff);
        Assert.Null(staff.Result);
    }

    [Fact]
    public void Requests_with_a_session_token_use_the_session_scheme_and_others_use_Entra_when_configured()
    {
        Assert.Equal(SessionAuthenticationHandler.SchemeName, EntraAuth.SchemeFor("Bearer lo_abc123", entraConfigured: true));
        Assert.Equal(EntraAuth.EntraScheme, EntraAuth.SchemeFor("Bearer eyJhbGciOi", entraConfigured: true));
        Assert.Equal(EntraAuth.EntraScheme, EntraAuth.SchemeFor(string.Empty, entraConfigured: true));
    }

    [Fact]
    public void Without_Entra_every_other_request_is_read_as_a_session_too()
    {
        Assert.Equal(SessionAuthenticationHandler.SchemeName, EntraAuth.SchemeFor("Bearer eyJhbGciOi", entraConfigured: false));
        Assert.Equal(SessionAuthenticationHandler.SchemeName, EntraAuth.SchemeFor(string.Empty, entraConfigured: false));
    }

    [Fact]
    public void Current_user_reads_name_and_role_from_claims()
    {
        var principal = User("a@x.org");
        ((ClaimsIdentity)principal.Identity!).AddClaim(new Claim(EntraAuth.AppRoleClaim, "FullAccess"));
        var svc = new ClaimsCurrentUserService(new HttpContextAccessor { HttpContext = new DefaultHttpContext { User = principal } }, new RoleOverrideTests.Env("Test"));
        Assert.Equal("a@x.org", svc.UserName);
        Assert.Equal(AppRole.FullAccess, svc.Role);
    }
}

public class RoleOverrideTests
{
    internal sealed class Env(string name) : Microsoft.Extensions.Hosting.IHostEnvironment
    {
        public string EnvironmentName { get; set; } = name;
        public string ApplicationName { get; set; } = "t";
        public string ContentRootPath { get; set; } = "";
        public Microsoft.Extensions.FileProviders.IFileProvider ContentRootFileProvider { get; set; } = null!;
    }

    private static ClaimsCurrentUserService Service(string actualRole, string? header, string env)
    {
        var ctx = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(
                [new Claim("preferred_username", "a@x.org"), new Claim(EntraAuth.AppRoleClaim, actualRole)], "test")),
        };
        if (header is not null) ctx.Request.Headers[ClaimsCurrentUserService.RoleOverrideHeader] = header;
        return new ClaimsCurrentUserService(new HttpContextAccessor { HttpContext = ctx }, new Env(env));
    }

    [Theory]
    [InlineData("Development")]
    [InlineData("Test")]
    public void Admin_can_act_as_a_lower_role_in_dev_and_test(string env) =>
        Assert.Equal(AppRole.Viewer, Service("Admin", "Viewer", env).Role);

    [Fact]
    public void An_admin_can_act_as_another_role_in_production_too() =>
        Assert.Equal(AppRole.Viewer, Service("Admin", "Viewer", "Production").Role);

    [Fact]
    public void Non_admins_cannot_escalate() =>
        Assert.Equal(AppRole.Viewer, Service("Viewer", "Admin", "Test").Role);
}

public class BootstrapAdminTests
{
    [Fact]
    public async Task Creates_the_built_in_administrator_when_missing()
    {
        using var db = TestDbContextFactory.Create();
        Assert.True(await BootstrapAdmin.EnsureAsync(db));
        var admin = db.AppUsers.Single();
        Assert.Equal("nathan.foster@bluegrassdevgroup.com", admin.Email);
        Assert.Equal(AppRole.Admin, admin.Role);
        Assert.True(admin.IsActive);
    }

    [Fact]
    public async Task Restores_an_existing_bootstrap_admin_to_an_active_Admin_once()
    {
        using var db = TestDbContextFactory.Create();
        db.AppUsers.Add(Person("nathan.foster@bluegrassdevgroup.com", AppRole.Viewer, active: false));
        await db.SaveChangesAsync();

        Assert.True(await BootstrapAdmin.EnsureAsync(db));
        Assert.False(await BootstrapAdmin.EnsureAsync(db));
        var admin = db.AppUsers.Single();
        Assert.Equal(AppRole.Admin, admin.Role);
        Assert.True(admin.IsActive);
    }

    private static AppUser Person(string email, AppRole role, bool active = true) =>
        new() { Email = email, DisplayName = email, Role = role, IsActive = active, SignInMethod = SignInMethod.Either };
}
