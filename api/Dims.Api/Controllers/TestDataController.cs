using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Infrastructure.Persistence;
using Dims.Domain.Entities;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Dims.Api.Controllers;

/// <summary>
/// Admin-only data reset actions, available ONLY when the API runs in the Development (local) or
/// Test environment. Every other environment gets 404, as if the endpoints did not exist.
/// </summary>
[ApiController]
[Route("api/test-data")]
public class TestDataController : ControllerBase
{
    public const int MaxTrainingDisasterResponses = 50;

    private readonly ApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;
    private readonly IHostEnvironment _environment;

    public TestDataController(ApplicationDbContext db, ICurrentUserService currentUser, IHostEnvironment environment)
    {
        _db = db;
        _currentUser = currentUser;
        _environment = environment;
    }

    private bool IsAvailable => _environment.IsDevelopment() || _environment.IsEnvironment("Test");

    public static readonly IReadOnlyList<TestDataActionDto> Actions =
    [
        new("test",
            "Reset to test data",
            "DELETES ALL data (Disaster Responses, Hotels, Clients, Contracts, Lodging Requests and the audit log), then loads the full " +
            "sample data set: 3 Disaster Responses (one Closed), 3 Hotels, Clients in every status, Contracts in every status including an " +
            "amended version, and Lodging Requests of every action type. Hotel map coordinates are not looked up.",
            RequiresCount: false),
        new("training",
            "Reset to training data",
            "DELETES ALL data (same as Reset to test data), then creates the number of empty Disaster Responses you choose, numbered " +
            "99# followed by the fiscal year (e.g. 991-27, 992-27). The fiscal year runs July to June and is named for the year it ends. " +
            "Everything else is left empty for trainees to enter themselves.",
            RequiresCount: true),
    ];

    /// <summary>The available actions and their descriptions. Also tells the web app whether to show the card.</summary>
    [HttpGet]
    public ActionResult<IReadOnlyList<TestDataActionDto>> GetActions()
    {
        if (!IsAvailable) return NotFound();
        if (!_currentUser.IsAdmin) return StatusCode(StatusCodes.Status403Forbidden);
        return Ok(Actions);
    }

    [HttpPost("test")]
    public async Task<ActionResult<TestDataResultDto>> ResetToTestData(CancellationToken ct)
    {
        if (!IsAvailable) return NotFound();
        if (!_currentUser.IsAdmin) return StatusCode(StatusCodes.Status403Forbidden);

        // No geocoding: avoids slow, rate-limited calls to an external service during a web request.
        await DatabaseSeeder.SeedAsync(_db, ct);
        return new TestDataResultDto("Database reset to the full test data set.");
    }

    /// <summary>
    /// Test and Development only: starts a session for an active user without the emailed code, so automated end-to-end runs can sign
    /// in as each sample user. Not available anywhere else (404). Anyone who can reach a Test API can use it, so keep the Test
    /// environment off the public internet.
    /// </summary>
    [HttpPost("sign-in")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthController.SessionDto>> SignIn(TestSignInDto dto, [FromServices] EmailSignInService signIn,
        [FromServices] IConfiguration configuration, CancellationToken ct)
    {
        if (!IsAvailable) return NotFound();
        // Outside local development the helper is off unless TestSignIn:Key is configured, and then every call must present it in
        // the X-Test-Key header. A deployed Test environment sets no key, so it cannot be used to sign in without the emailed code.
        if (!_environment.IsDevelopment()
            && !KeyMatches(configuration["TestSignIn:Key"], Request.Headers["X-Test-Key"].ToString()))
            return NotFound();

        var email = EmailSignInService.NormalizeEmail(dto.Email);
        var user = email is null ? null : await _db.AppUsers.FirstOrDefaultAsync(u => u.Email == email && u.IsActive, ct);
        if (user is null) return NotFound("No active user has that email address.");

        var result = await signIn.StartSessionAsync(user, ct);
        return AuthController.ToSession(result);
    }

    public record TestSignInDto(string? Email);

    /// <summary>True when a key is configured (16+ characters) and the presented one is identical; compared in constant time.</summary>
    public static bool KeyMatches(string? configured, string? presented)
    {
        if (string.IsNullOrEmpty(configured) || configured.Length < 16 || string.IsNullOrEmpty(presented)) return false;
        return System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(
            System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(configured)),
            System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(presented)));
    }

    [HttpPost("training")]
    public async Task<ActionResult<TestDataResultDto>> ResetToTrainingData(TrainingDataRequestDto dto, CancellationToken ct)
    {
        if (!IsAvailable) return NotFound();
        if (!_currentUser.IsAdmin) return StatusCode(StatusCodes.Status403Forbidden);
        if (dto.Count < 1 || dto.Count > MaxTrainingDisasterResponses)
            return BadRequest($"Number of Disaster Responses must be between 1 and {MaxTrainingDisasterResponses}.");

        var created = await DatabaseSeeder.SeedTrainingAsync(_db, dto.Count, DateOnly.FromDateTime(DateTime.Today), ct);
        return new TestDataResultDto($"Database reset to training data: {created} Disaster Response(s) created.");
    }
}
