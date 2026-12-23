using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Enums;
using Dims.Infrastructure.Services;
using static Dims.Tests.Results;

namespace Dims.Tests;

/// <summary>
/// Editable records carry an optimistic-concurrency token: the edit sends back the row version it read. The in-memory database does
/// not generate row versions, so this covers the API contract (a malformed token is refused, a missing one from an older browser
/// still saves); the stale-token 409 is enforced by SQL Server.
/// </summary>
public class RowVersionTests
{
    [Fact]
    public async Task A_disaster_response_update_with_a_malformed_row_version_is_refused_and_a_missing_one_still_saves()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var user = new TestCurrentUser(AppRole.Admin);
        var controller = new DisasterResponsesController(db, user, new DrAccessScope(db, user));
        var dto = DisasterResponsesControllerTests.Dto(dr.DrNumber);

        Assert.Equal(400, StatusOf(await controller.Update(dr.Id, dto with { RowVersion = "not base64!" }, default)));
        Assert.Equal(200, StatusOf(await controller.Update(dr.Id, dto, default)));
    }
}
