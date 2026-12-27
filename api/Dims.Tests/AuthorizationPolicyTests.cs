using System.Reflection;
using Dims.Api.Auth;
using Dims.Api.Controllers;
using Dims.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;

namespace Dims.Tests;

public class AuthorizationPolicyTests
{
    [Theory]
    [InlineData(AppRole.Admin, true, true, true)]
    [InlineData(AppRole.FullAccess, true, false, true)]
    [InlineData(AppRole.Viewer, false, false, false)]
    [InlineData(AppRole.DrUser, false, false, true)]
    public async Task Each_role_passes_only_the_policies_it_is_entitled_to(AppRole role, bool canEdit, bool admin, bool canEditEquipment)
    {
        Assert.Equal(canEdit, await PolicyAssert.PassesAsync(role, Policies.CanEdit));
        Assert.Equal(canEditEquipment, await PolicyAssert.PassesAsync(role, Policies.CanEditEquipment));
        Assert.Equal(admin, await PolicyAssert.PassesAsync(role, Policies.Admin));
    }

    // Anything that changes data, or is not a plain read, must say who may do it. Controllers listed here are open on purpose:
    // each one checks for itself, or only ever touches the caller's own data.
    private static readonly HashSet<string> OpenByDesign =
    [
        "AuthController",            // sign-in and sign-out
        "UserPreferencesController", // the caller's own preferences only
        "DrRequestsController",      // DR users only ([AllowDrUser]); checks the role and the assignment itself
        "TestDataController",        // answers 404 outside Development/Test before checking for an admin
        "NotificationsController",  // marks only the caller's own place in the notification list
    ];

    // Individual actions that are open on purpose: opening the contracts grid refreshes e-signature statuses for every role, and
    // the action only copies the provider's current status onto the contract.
    private static readonly HashSet<string> OpenActions = ["ContractSigningController.RefreshSigningStatus"];

    private static IEnumerable<MethodInfo> WriteActions() =>
        typeof(AuthController).Assembly.GetTypes()
            .Where(t => typeof(ControllerBase).IsAssignableFrom(t) && !t.IsAbstract)
            .SelectMany(t => t.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly))
            .Where(m => m.GetCustomAttributes().OfType<HttpMethodAttribute>()
                .Any(a => a.HttpMethods.Any(h => h is "POST" or "PUT" or "PATCH" or "DELETE")));

    [Fact]
    public void Every_write_action_declares_a_policy_unless_its_controller_is_open_by_design()
    {
        var undeclared = WriteActions()
            .Where(m => !OpenByDesign.Contains(m.DeclaringType!.Name) && !OpenActions.Contains($"{m.DeclaringType!.Name}.{m.Name}") && PolicyAssert.PolicyOf(m) is null)
            .Select(m => $"{m.DeclaringType!.Name}.{m.Name}")
            .ToList();

        Assert.True(undeclared.Count == 0, "Write actions with no [Authorize(Policy = ...)]: " + string.Join(", ", undeclared));
    }

    [Fact]
    public void Every_declared_policy_is_one_the_app_registers()
    {
        var known = new[] { Policies.CanEdit, Policies.CanEditEquipment, Policies.Admin };
        var unknown = typeof(AuthController).Assembly.GetTypes()
            .Where(t => typeof(ControllerBase).IsAssignableFrom(t))
            .SelectMany(t => t.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly).Select(PolicyAssert.PolicyOf))
            .Where(p => p is not null && !known.Contains(p))
            .ToList();

        Assert.Empty(unknown);
    }

    [Fact]
    public void Plain_reads_stay_open_to_every_signed_in_role()
    {
        foreach (var (controller, action) in new (Type, string)[]
        {
            (typeof(DisasterResponsesController), nameof(DisasterResponsesController.GetAll)),
            (typeof(LookupsController), nameof(LookupsController.GetAll)),
        })
            Assert.Null(PolicyAssert.PolicyOf(controller, action));
    }

    [Fact]
    public void Editing_needs_CanEdit_and_administration_needs_Admin()
    {
        Assert.Equal(Policies.Admin, PolicyAssert.PolicyOf(typeof(DisasterResponsesController), nameof(DisasterResponsesController.Create)));
        Assert.Equal(Policies.Admin, PolicyAssert.PolicyOf(typeof(SettingsController), nameof(SettingsController.Update)));
    }
}
