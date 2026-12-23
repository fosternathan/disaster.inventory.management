using System.Security.Claims;
using Dims.Api.Auth;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Http;

namespace Dims.Tests;

public class CurrentUserServiceTests
{
    [Fact]
    public void The_role_is_read_from_the_user_attached_after_the_service_was_created()
    {
        // The service can be created before authentication has attached the signed-in user to the request.
        var accessor = new HttpContextAccessor { HttpContext = new DefaultHttpContext() };
        var service = new ClaimsCurrentUserService(accessor, new RoleOverrideTests.Env("Development"));

        accessor.HttpContext!.User = new ClaimsPrincipal(new ClaimsIdentity(
            [new Claim("preferred_username", "nathan.foster@bluegrassdevgroup.com"), new Claim(EntraAuth.AppRoleClaim, "Admin")], "test"));

        Assert.Equal(AppRole.Admin, service.Role);
        Assert.Equal("nathan.foster@bluegrassdevgroup.com", service.UserName);
    }

    [Fact]
    public void A_request_with_no_signed_in_user_is_a_Viewer_not_an_admin()
    {
        var accessor = new HttpContextAccessor { HttpContext = new DefaultHttpContext() };
        var service = new ClaimsCurrentUserService(accessor, new RoleOverrideTests.Env("Development"));

        Assert.Equal(AppRole.Viewer, service.Role);
        Assert.Equal("unknown", service.UserName);
    }
}
