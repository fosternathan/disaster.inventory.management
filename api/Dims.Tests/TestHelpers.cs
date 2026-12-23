using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Infrastructure;

namespace Dims.Tests;

/// <summary>Reads status codes and payloads out of controller results without an HTTP pipeline.</summary>
internal static class Results
{
    public static int? StatusOf(IActionResult result) => result switch
    {
        IStatusCodeActionResult s => s.StatusCode,
        _ => null,
    };

    public static int? StatusOf<T>(ActionResult<T> result) =>
        result.Result is null ? 200 : StatusOf(result.Result);

    /// <summary>The returned DTO, whether it came back as a bare value, Ok(...) or CreatedAtAction(...).</summary>
    public static T ValueOf<T>(ActionResult<T> result) => result.Value ?? result.Result switch
    {
        ObjectResult { Value: T value } => value,
        _ => throw new Xunit.Sdk.XunitException($"Expected a {typeof(T).Name} payload but got {result.Result?.GetType().Name ?? "null"}."),
    };

    /// <summary>The message passed to BadRequest("...") / Conflict("...").</summary>
    public static string? MessageOf(IActionResult? result) => (result as ObjectResult)?.Value as string;

    public static string? MessageOf<T>(ActionResult<T> result) => MessageOf(result.Result);
}

/// <summary>Minimal valid entities; override only what a test cares about.</summary>
internal static class Seed
{
    public static DisasterResponse DisasterResponse(ApplicationDbContext db, string drNumber = "123-26",
        DisasterResponseStatus status = DisasterResponseStatus.Open, string name = "Test DR")
    {
        var dr = new DisasterResponse { Name = name, DrNumber = drNumber, Status = status };
        db.DisasterResponses.Add(dr);
        db.SaveChangesAsync().GetAwaiter().GetResult(); // async path: stamps + audit run as in production
        return dr;
    }
}
