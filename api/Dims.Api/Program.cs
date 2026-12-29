using System.Text.Json.Serialization;
using Dims.Api;
using Dims.Api.Auth;
using Dims.Api.Services;
using Dims.Api.Telemetry;
using Dims.Application.Abstractions;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

const string CorsPolicy = "Default";

builder.Services.AddControllers(options =>
    {
        options.Filters.Add<DrUserAccessFilter>();
        options.Filters.Add<ScreenAccessFilter>();
    })
    .AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddProblemDetails();
builder.Services.AddHealthChecks();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

// Credentials (email) come from the environment's Key Vault when KeyVault:Uri is set. This runs before
// the host is built so they are part of configuration; problems are logged once the app is built.
var keyVaultProblems = KeyVaultSecretLoader.Load(builder.Configuration);

var telemetryEnabled = builder.Services.AddDimsTelemetry(builder.Configuration, builder.Environment);

builder.Services.AddHttpContextAccessor();
builder.AddDimsAuth();
builder.Services.AddDimsRateLimiting(builder.Configuration);

// Any secret setting stored in the database is encrypted with Data Protection (none today: credentials live in Key Vault).
builder.Services.AddDimsDataProtection(builder.Configuration, builder.Environment);
builder.Services.AddSingleton<ISecretProtector, DataProtectionSecretProtector>();
// Sign-in by emailed code (the alternative to Entra ID): issues codes and session tokens.
builder.Services.AddScoped<EmailSignInService>();
builder.Services.AddScoped<SecurityEventLog>();
builder.Services.AddScoped<IDrAccessScope, DrAccessScope>();
builder.Services.AddDimsDocumentStorage(builder.Configuration);
builder.Services.AddDimsEmail();
// Hotels from Disaster Lodging Management. Redirects are not followed, so the key only ever goes to the address an Admin saved.
builder.Services.AddHttpClient<ILodgingHotels, LodgingHotelsClient>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(8);
    client.MaxResponseContentBufferSize = 2 * 1024 * 1024;
}).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
builder.Services.AddHostedService<Dims.Api.Services.OutboxSender>();

builder.Services.AddDbContext<ApplicationDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("DimsDb")));
// Everything outside Infrastructure asks for the interface; it is the same scoped context instance.
builder.Services.AddScoped<IApplicationDbContext>(services => services.GetRequiredService<ApplicationDbContext>());

var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
builder.Services.AddCors(options =>
{
    options.AddPolicy(CorsPolicy, policy =>
        policy.WithOrigins(allowedOrigins)
              .AllowAnyHeader()
              .AllowAnyMethod()
              // So the web app can give a downloaded document the name the server chose.
              .WithExposedHeaders("Content-Disposition"));
});

var app = builder.Build();

app.Logger.LogInformation(
    "Dims API starting in {Environment}; Application Insights telemetry {TelemetryState}.",
    app.Environment.EnvironmentName, telemetryEnabled ? "enabled" : "disabled (no connection string)");
foreach (var problem in keyVaultProblems) app.Logger.LogError("{Problem}", problem);

if (builder.Configuration.GetValue<bool>("Database:ApplyMigrationsOnStartup"))
{
    await using var scope = app.Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
    await db.Database.MigrateAsync();
}

// Built-in lookup values (including the US states and territories) are seeded in every environment; idempotent,
// never touches existing rows. Best-effort so a not-yet-migrated database doesn't stop the API starting.
try
{
    await using var scope = app.Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
    await LookupSeeder.EnsureDefaultsAsync(db);
    await CatalogSeeder.EnsureDefaultsAsync(db);
    // The built-in roles and their access (idempotent; an existing role is never overwritten).
    await RoleSeeder.EnsureBuiltInAsync(db);
}
catch (Exception ex)
{
    app.Logger.LogError(ex, "Could not seed the built-in lookup values; is the database migrated and reachable?");
}

// Every setting the app knows about gets a row (idempotent), so new settings show up on the Settings page after a deploy.
try
{
    await using var scope = app.Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
    var added = await AppSettingsSeeder.EnsureKnownAsync(db);
    if (added > 0) app.Logger.LogInformation("Added {Count} missing setting(s) to the Settings table.", added);
}
catch (Exception ex)
{
    app.Logger.LogError(ex, "Could not seed the known settings; is the database migrated and reachable?");
}

// Secret settings saved as plain text before secrets were encrypted are encrypted now (idempotent).
try
{
    await using var scope = app.Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
    var protector = scope.ServiceProvider.GetRequiredService<ISecretProtector>();
    var encrypted = await SecretSettingsSeeder.EncryptPlaintextAsync(db, protector);
    if (encrypted > 0) app.Logger.LogInformation("Encrypted {Count} secret setting(s) that were stored as plain text.", encrypted);
}
catch (Exception ex)
{
    app.Logger.LogError(ex, "Could not encrypt the stored secret settings; are the database and the Data Protection key store reachable?");
}

// The bootstrap admin is an active Admin user in every environment (idempotent) so access can always be managed. Auth:BootstrapAdminEmail
// overrides the built-in address, so a different tenant can name its own first administrator.
var bootstrapAdminEmail = builder.Configuration["Auth:BootstrapAdminEmail"] is { Length: > 0 } configuredAdmin ? configuredAdmin.Trim() : BootstrapAdmin.Email;
try
{
    await using var scope = app.Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
    if (await BootstrapAdmin.EnsureAsync(db, bootstrapAdminEmail))
        app.Logger.LogInformation("Made {Email} an active Admin user.", bootstrapAdminEmail);
}
catch (Exception ex)
{
    app.Logger.LogError(ex, "Could not seed the bootstrap admin {Email}; is the database migrated and reachable?", bootstrapAdminEmail);
}

// The sample users (one per role) are added to the Test and Development databases on every start when missing, so databases
// that already had data get them too. Existing users are never changed.
if (app.Environment.IsDevelopment() || app.Environment.IsEnvironment("Test"))
{
    try
    {
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        await DatabaseSeeder.SeedSampleUsersAsync(db);
    }
    catch (Exception ex)
    {
        app.Logger.LogError(ex, "Could not add the sample users; is the database migrated and reachable?");
    }
}

// The sender address (EmailFrom) is filled in from Email:FromAddress when blank in every environment, local included;
// an address an admin has entered is never replaced.
await SeedEmailSettingsAsync();

async Task SeedEmailSettingsAsync()
{
    try
    {
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        if (await EmailSettingsSeeder.EnsureAsync(db, builder.Configuration["Email:FromAddress"]))
            app.Logger.LogInformation("Filled in the email settings from configuration.");
    }
    catch (Exception ex)
    {
        app.Logger.LogError(ex, "Could not seed the email settings; is the database migrated and reachable?");
    }
}

// Automatic sample data is only allowed in the explicitly named Test
// environment, and SeedIfEmptyAsync will never replace existing records.
if (app.Environment.IsEnvironment("Test")
    && builder.Configuration.GetValue<bool>("Database:SeedSampleData"))
{
    await using var scope = app.Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
    var seeded = await DatabaseSeeder.SeedIfEmptyAsync(db);
    app.Logger.LogInformation(seeded
        ? "Seeded the test database with sample data."
        : "Skipped sample data seeding because the database already contains application data.");
}

// `dotnet run -- seed` populates comprehensive local dev sample data and exits
// without starting Kestrel. See README.md "Seed data".
if (args.Contains("seed"))
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
    await DatabaseSeeder.SeedAsync(db);
    await EmailSettingsSeeder.EnsureAsync(db, builder.Configuration["Email:FromAddress"]);
    Console.WriteLine("Database seeded.");
    return;
}

// The API explorer lists every route and parameter; only Development shows it (Test is reachable by more people than the team).
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

// Unhandled exceptions become a plain 500 problem response instead of leaking a stack trace or exception text.
app.UseExceptionHandler();
// Behind the Container Apps ingress the socket address is the proxy's. Read the caller's address from X-Forwarded-For (the last
// entry, which the ingress itself appended) so rate limits and the security log see real clients, not one shared address.
app.UseForwardedHeaders(new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto,
    ForwardLimit = 1,
    KnownIPNetworks = { },
    KnownProxies = { },
});
if (!app.Environment.IsDevelopment()) app.UseHsts();
app.UseHttpsRedirection();
// Baseline hardening headers on every response; the API only returns JSON and downloads, so a locked-down CSP is safe.
app.Use(async (context, next) =>
{
    var headers = context.Response.Headers;
    headers["X-Content-Type-Options"] = "nosniff";
    headers["X-Frame-Options"] = "DENY";
    headers["Referrer-Policy"] = "no-referrer";
    headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'";
    await next();
});
// Refused requests (401/403) are written to the security log; placed before authentication so it sees the final response.
app.UseMiddleware<Dims.Api.Auth.SecurityEventMiddleware>();
app.UseCors(CorsPolicy);
app.UseAuthentication();
app.UseAuthorization();
// After authentication so requests are limited per signed-in user rather than per (proxy) address.
app.UseRateLimiter();
app.MapControllers();
// Liveness probe for the host (container / App Service); answers without signing in and touches no data.
app.MapHealthChecks("/healthz").AllowAnonymous().DisableRateLimiting();

app.Run();

// Lets the integration tests start the API in-process.
public partial class Program;
