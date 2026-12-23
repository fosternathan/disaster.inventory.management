using System.Security.Claims;
using Dims.Api.Auth;
using Dims.Api.Controllers;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.Extensions.Configuration;

namespace Dims.Tests;

/// <summary>Each user signs in by emailed code, Microsoft (Entra ID) or either; Entra cannot be chosen where it is not set up.</summary>
public class SignInMethodTests
{
    private static IConfiguration Config(bool entra) =>
        new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Email:FromAddress"] = "noreply@example.org",
            ["AzureAd:ClientId"] = entra ? "00000000-0000-0000-0000-000000000001" : null,
        }).Build();

    private static UsersController Users(ApplicationDbContext db, bool entra) =>
        new(db, new TestCurrentUser(AppRole.Admin, "boss@x.org"), new SecurityEventLog(db), Config(entra));

    private static EmailSignInService SignIn(ApplicationDbContext db, CapturingEmailSender sender) =>
        new(db, sender, Config(false), new RoleOverrideTests.Env("Test"),
            Microsoft.Extensions.Logging.Abstractions.NullLogger<EmailSignInService>.Instance, new SecurityEventLog(db));

    private static async Task<ApplicationDbContext> DbWithUser(SignInMethod method)
    {
        var db = TestDbContextFactory.Create();
        db.AppUsers.Add(new AppUser { Email = "sam@example.org", DisplayName = "Sam", Role = AppRole.Viewer, SignInMethod = method });
        await db.SaveChangesAsync();
        return db;
    }

    [Theory]
    [InlineData(SignInMethod.Email, true, false)]
    [InlineData(SignInMethod.Entra, false, true)]
    [InlineData(SignInMethod.Either, true, true)]
    public void A_method_allows_email_and_Entra_as_chosen(SignInMethod method, bool email, bool entra)
    {
        var user = new AppUser { SignInMethod = method };
        Assert.Equal(email, user.AllowsEmailSignIn);
        Assert.Equal(entra, user.AllowsEntraSignIn);
    }

    [Fact]
    public void A_new_user_signs_in_by_email_unless_told_otherwise() =>
        Assert.Equal(SignInMethod.Email, new AppUser().SignInMethod);

    [Fact]
    public async Task No_code_is_emailed_to_a_user_who_signs_in_with_Microsoft()
    {
        using var db = await DbWithUser(SignInMethod.Entra);
        var sender = new CapturingEmailSender();

        await SignIn(db, sender).RequestCodeAsync("sam@example.org");

        Assert.Empty(sender.Sent);
        Assert.Contains(db.SecurityLog.ToList(), e => e.Outcome == SecurityEvents.OutcomeBlocked && e.Detail!.Contains("Microsoft"));
    }

    [Theory]
    [InlineData(SignInMethod.Email)]
    [InlineData(SignInMethod.Either)]
    public async Task A_code_is_emailed_and_accepted_when_email_is_allowed(SignInMethod method)
    {
        using var db = await DbWithUser(method);
        var sender = new CapturingEmailSender();
        var service = SignIn(db, sender);

        await service.RequestCodeAsync("sam@example.org");
        var result = await service.SignInWithCodeAsync("sam@example.org", sender.LastCode());

        Assert.NotNull(result);
    }

    [Fact]
    public async Task A_code_issued_before_the_user_moved_to_Microsoft_no_longer_signs_them_in()
    {
        using var db = await DbWithUser(SignInMethod.Email);
        var sender = new CapturingEmailSender();
        var service = SignIn(db, sender);
        await service.RequestCodeAsync("sam@example.org");
        db.AppUsers.Single().SignInMethod = SignInMethod.Entra;
        await db.SaveChangesAsync();

        Assert.Null(await service.SignInWithCodeAsync("sam@example.org", sender.LastCode()));
    }

    [Fact]
    public void A_user_set_to_email_only_gets_no_role_from_a_Microsoft_token()
    {
        var token = new ClaimsPrincipal(new ClaimsIdentity([new Claim("preferred_username", "sam@example.org")], "test"));
        var emailOnly = new AppUser { Email = "sam@example.org", Role = AppRole.Admin, SignInMethod = SignInMethod.Email };
        var microsoft = new AppUser { Email = "sam@example.org", Role = AppRole.Admin, SignInMethod = SignInMethod.Entra };
        var either = new AppUser { Email = "sam@example.org", Role = AppRole.Admin, SignInMethod = SignInMethod.Either };

        Assert.Null(AppRoleClaimsTransformation.Resolve(token, [emailOnly]));
        Assert.Equal(AppRole.Admin, AppRoleClaimsTransformation.Resolve(token, [microsoft]));
        Assert.Equal(AppRole.Admin, AppRoleClaimsTransformation.Resolve(token, [either]));
    }

    [Theory]
    [InlineData("Entra")]
    [InlineData("Either")]
    public async Task Microsoft_sign_in_cannot_be_chosen_for_a_new_user_where_Entra_is_not_set_up(string method)
    {
        using var db = TestDbContextFactory.Create();
        var dto = new UsersController.CreateUserDto("new@x.org", "New", "Viewer", true, false, method);

        var result = await Users(db, entra: false).Create(dto, SignIn(db, new CapturingEmailSender()), CancellationToken.None);

        Assert.Equal(400, Results.StatusOf(result));
        Assert.Empty(db.AppUsers);
    }

    [Fact]
    public async Task Microsoft_sign_in_can_be_chosen_when_Entra_is_set_up()
    {
        using var db = TestDbContextFactory.Create();
        var dto = new UsersController.CreateUserDto("new@x.org", "New", "Viewer", true, false, "Entra");

        await Users(db, entra: true).Create(dto, SignIn(db, new CapturingEmailSender()), CancellationToken.None);

        Assert.Equal(SignInMethod.Entra, db.AppUsers.Single().SignInMethod);
    }

    [Fact]
    public async Task A_new_user_defaults_to_email_and_an_unknown_method_is_refused()
    {
        using var db = TestDbContextFactory.Create();
        var users = Users(db, entra: true);
        var sender = new CapturingEmailSender();

        Assert.Equal(400, Results.StatusOf(await users.Create(
            new("a@x.org", "A", "Viewer", true, false, "Carrier pigeon"), SignIn(db, sender), CancellationToken.None)));
        await users.Create(new("b@x.org", "B", "Viewer"), SignIn(db, sender), CancellationToken.None);

        Assert.Equal(SignInMethod.Email, db.AppUsers.Single(u => u.Email == "b@x.org").SignInMethod);
    }

    [Fact]
    public async Task A_user_already_on_Microsoft_can_still_be_edited_where_Entra_is_not_set_up()
    {
        using var db = await DbWithUser(SignInMethod.Either);
        var id = db.AppUsers.Single().Id;
        var users = Users(db, entra: false);

        // Unchanged (or omitted) is fine; moving a user onto Microsoft is not.
        Assert.Equal(200, Results.StatusOf(await users.Update(id, new("Sam Q", "Viewer", true, "Either"), CancellationToken.None)));
        Assert.Equal(200, Results.StatusOf(await users.Update(id, new("Sam R", "Viewer", true), CancellationToken.None)));
        await users.Update(id, new("Sam R", "Viewer", true, "Email"), CancellationToken.None);
        Assert.Equal(400, Results.StatusOf(await users.Update(id, new("Sam R", "Viewer", true, "Entra"), CancellationToken.None)));
        Assert.Equal(SignInMethod.Email, db.AppUsers.Single().SignInMethod);
    }

    private static EmailSignInService SignInWith(ApplicationDbContext db, CapturingEmailSender sender, params (string Key, string? Value)[] settings) =>
        new(db, sender, new ConfigurationBuilder().AddInMemoryCollection(
                settings.Append((Key: "Email:FromAddress", Value: (string?)"noreply@example.org")).ToDictionary(x => x.Key, x => x.Value)).Build(),
            new RoleOverrideTests.Env("Test"), Microsoft.Extensions.Logging.Abstractions.NullLogger<EmailSignInService>.Instance, new SecurityEventLog(db));

    [Fact]
    public async Task The_sign_in_code_email_says_where_to_sign_in()
    {
        using var db = await DbWithUser(SignInMethod.Email);
        var sender = new CapturingEmailSender();

        await SignInWith(db, sender, ("Cors:AllowedOrigins:0", "https://lodging.example.org/")).RequestCodeAsync("sam@example.org");

        Assert.Contains("Sign in at: https://lodging.example.org", sender.Sent[0].Body);
    }

    [Fact]
    public async Task The_invitation_says_where_to_sign_in()
    {
        using var db = await DbWithUser(SignInMethod.Email);
        var sender = new CapturingEmailSender();

        await SignInWith(db, sender, ("Web:BaseUrl", "https://lodging.example.org")).SendInvitationAsync(db.AppUsers.Single());

        Assert.Contains("Sign in at: https://lodging.example.org", sender.Sent[0].Body);
    }

    [Fact]
    public async Task The_browsers_own_address_is_used_only_when_it_is_an_allowed_origin()
    {
        using var db = await DbWithUser(SignInMethod.Email);
        var service = SignInWith(db, new CapturingEmailSender(),
            ("Cors:AllowedOrigins:0", "https://test.example.org"), ("Cors:AllowedOrigins:1", "https://lodging.example.org"));

        Assert.Equal("https://lodging.example.org", service.WebBaseUrl("https://lodging.example.org/"));
        Assert.Equal("https://test.example.org", service.WebBaseUrl("https://evil.example.com")); // forged: falls back to the first allowed
        Assert.Equal("https://test.example.org", service.WebBaseUrl(null));
    }

    [Fact]
    public async Task Web_BaseUrl_wins_over_the_allowed_origins_and_nothing_configured_adds_no_link()
    {
        using var db = await DbWithUser(SignInMethod.Email);
        Assert.Equal("https://app.example.org",
            SignInWith(db, new CapturingEmailSender(), ("Web:BaseUrl", "https://app.example.org"), ("Cors:AllowedOrigins:0", "https://other.example.org")).WebBaseUrl());

        var sender = new CapturingEmailSender();
        await SignInWith(db, sender).RequestCodeAsync("sam@example.org");
        Assert.DoesNotContain("Sign in at", sender.Sent[0].Body);
    }
}
