using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;

namespace Dims.Api.Controllers;

/// <summary>
/// Lets the browser re-check a list it already has: the response carries an ETag (a hash of the JSON), and a request that sends it back in
/// <c>If-None-Match</c> gets an empty 304 when nothing changed. The grids poll every 30 seconds, so most polls become a few bytes. The
/// database is still read (the hash is of the result); this saves the transfer, not the query. Only successful JSON GETs are tagged.
/// </summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class ETagAttribute : Attribute, IAsyncResultFilter
{
    public async Task OnResultExecutionAsync(ResultExecutingContext context, ResultExecutionDelegate next)
    {
        var request = context.HttpContext.Request;
        if (HttpMethods.IsGet(request.Method) && context.Result is ObjectResult { Value: { } value, StatusCode: null or 200 })
        {
            var options = context.HttpContext.RequestServices.GetRequiredService<IOptions<Microsoft.AspNetCore.Mvc.JsonOptions>>().Value;
            var hash = SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(value, value.GetType(), options.JsonSerializerOptions));
            var etag = $"\"{Convert.ToBase64String(hash, 0, 12)}\"";

            var response = context.HttpContext.Response;
            response.Headers.ETag = etag;
            // The body depends on who is asking (role-dependent fields), so a cache must not share it between users.
            response.Headers.CacheControl = "private, no-cache";

            if (request.Headers.IfNoneMatch.Any(candidate => candidate == etag))
            {
                context.Result = new StatusCodeResult(StatusCodes.Status304NotModified);
            }
        }

        await next();
    }
}
