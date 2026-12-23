using Dims.Api.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using static Dims.Api.Services.Outcomes;

namespace Dims.Tests;

public class OutcomeTests
{
    [Fact]
    public void A_value_is_a_success_with_no_failure_response()
    {
        Outcome<string> ok = "hello";

        Assert.True(ok.IsSuccess);
        Assert.Null(ok.ToFailureResult());
        Assert.Equal("hello", ok.ToActionResult().Value);
    }

    [Fact]
    public void Created_is_a_success()
    {
        var created = Outcome<int>.Created(7);

        Assert.True(created.IsSuccess);
        Assert.Equal(OutcomeKind.Created, created.Kind);
        Assert.Null(created.ToFailureResult());
    }

    [Theory]
    [InlineData(OutcomeKind.BadRequest, typeof(BadRequestObjectResult), 400)]
    [InlineData(OutcomeKind.NotFound, typeof(NotFoundResult), 404)]
    [InlineData(OutcomeKind.Conflict, typeof(ConflictObjectResult), 409)]
    [InlineData(OutcomeKind.Forbidden, typeof(StatusCodeResult), 403)]
    [InlineData(OutcomeKind.Unavailable, typeof(ObjectResult), 503)]
    [InlineData(OutcomeKind.BadGateway, typeof(ObjectResult), 502)]
    public void Each_refusal_becomes_its_http_response(OutcomeKind kind, Type resultType, int status)
    {
        Outcome<string> outcome = new Failure(kind, "why");

        var result = outcome.ToFailureResult();

        Assert.IsType(resultType, result);
        Assert.Equal(status, (result as Microsoft.AspNetCore.Mvc.Infrastructure.IStatusCodeActionResult)!.StatusCode);
        Assert.False(outcome.IsSuccess);
    }

    [Fact]
    public void The_helpers_carry_their_message()
    {
        Outcome<string> bad = BadRequest("no");

        Assert.Equal("no", ((BadRequestObjectResult)bad.ToFailureResult()!).Value);
    }
}
