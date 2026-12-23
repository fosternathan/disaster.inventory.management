using Microsoft.AspNetCore.Mvc;

namespace Dims.Api.Services;

public enum OutcomeKind { Ok, Created, BadRequest, NotFound, Conflict, Forbidden, Unavailable, BadGateway }

/// <summary>A refusal from a service: what went wrong, without any HTTP types. The controller turns it into a response.</summary>
public readonly record struct Failure(OutcomeKind Kind, string? Message = null);

/// <summary>What a service call produced: a value (200, or 201 when <see cref="Outcome{T}.Created"/>) or a <see cref="Failure"/>.</summary>
public readonly record struct Outcome<T>(OutcomeKind Kind, T? Value, string? Message)
{
    public bool IsSuccess => Kind is OutcomeKind.Ok or OutcomeKind.Created;

    public static Outcome<T> Created(T value) => new(OutcomeKind.Created, value, null);

    public static implicit operator Outcome<T>(T value) => new(OutcomeKind.Ok, value, null);

    public static implicit operator Outcome<T>(Failure failure) => new(failure.Kind, default, failure.Message);
}

/// <summary>The failures a service can return; services import this with <c>using static</c> so a refusal reads like the controller's own.</summary>
public static class Outcomes
{
    public static Failure BadRequest(string message) => new(OutcomeKind.BadRequest, message);
    public static Failure NotFound() => new(OutcomeKind.NotFound);
    public static Failure Conflict(string message) => new(OutcomeKind.Conflict, message);
    public static Failure Forbidden() => new(OutcomeKind.Forbidden);
    public static Failure Unavailable(string message) => new(OutcomeKind.Unavailable, message);
    public static Failure BadGateway(string message) => new(OutcomeKind.BadGateway, message);

    /// <summary>The 200 response for a success, or the response for a refusal.</summary>
    public static ActionResult<T> ToActionResult<T>(this Outcome<T> outcome) => outcome.ToFailureResult() is { } failure ? failure : outcome.Value!;

    /// <summary>The response for a refusal (null for a success).</summary>
    public static ActionResult? ToFailureResult<T>(this Outcome<T> outcome) => outcome.Kind switch
    {
        OutcomeKind.BadRequest => new BadRequestObjectResult(outcome.Message),
        OutcomeKind.NotFound => new NotFoundResult(),
        OutcomeKind.Conflict => new ConflictObjectResult(outcome.Message),
        OutcomeKind.Forbidden => new StatusCodeResult(StatusCodes.Status403Forbidden),
        OutcomeKind.Unavailable => new ObjectResult(outcome.Message) { StatusCode = StatusCodes.Status503ServiceUnavailable },
        OutcomeKind.BadGateway => new ObjectResult(outcome.Message) { StatusCode = StatusCodes.Status502BadGateway },
        _ => null,
    };
}
