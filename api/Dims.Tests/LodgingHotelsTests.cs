using System.Net;
using System.Text;
using Dims.Api.Controllers;
using Dims.Application.Abstractions;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Domain.Secrets;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dims.Tests;

// Scenarios 220 to 227 in docs/test-scenarios.md.
public class LodgingHotelsTests
{
    private const string Key = "unit-test-key-0123456789-0123456789";
    private const string TwoHotels = """
        {"drNumber":"466-22","drFound":true,"hotels":[
          {"id":51,"name":"Lakeside Lodge","addressLine1":"9 Shore Road","city":"Benton","stateCode":"ky","zipCode":"42025","phone":"555-0151"},
          {"id":52,"name":"comfort inn suites","city":"MAYFIELD","stateCode":"KY"}]}
        """;

    /// <summary>Stands in for Lodging: records what was asked and answers what it is told to.</summary>
    private sealed class FakeLodging(HttpStatusCode status = HttpStatusCode.OK, string body = TwoHotels, Exception? fails = null) : HttpMessageHandler
    {
        public List<HttpRequestMessage> Asked { get; } = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Asked.Add(request);
            return fails is not null ? throw fails : Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") });
        }
    }

    private static LodgingHotelsClient Client(ApplicationDbContext db, HttpMessageHandler handler, string? key = Key) =>
        new(new HttpClient(handler), db, new ConfigurationBuilder().AddInMemoryCollection([new(AppSecrets.LodgingApiKey, key)]).Build(), NullLogger<LodgingHotelsClient>.Instance);

    private static async Task<ApplicationDbContext> SeededAsync(bool enabled = true, string url = "https://lodging.example.org/api")
    {
        var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        db.AppSettings.AddRange(new AppSetting { Key = AppSettingKeys.LodgingHotelsEnabled, Value = enabled ? "true" : "false" }, new AppSetting { Key = AppSettingKeys.LodgingApiUrl, Value = url });
        await db.SaveChangesAsync();
        return db;
    }

    private static Task<int> DrAsync(ApplicationDbContext db, string number) => db.DisasterResponses.Where(d => d.DrNumber == number).Select(d => d.Id).SingleAsync();

    private static HotelsController Hotels(ApplicationDbContext db, ILodgingHotels lodging, AppRole role = AppRole.Admin)
    {
        var user = new TestCurrentUser(role);
        return new(db, new DrAccessScope(db, user), user, lodging);
    }

    private static RosterController Roster(ApplicationDbContext db, ILodgingHotels lodging, AppRole role = AppRole.Admin)
    {
        var user = new TestCurrentUser(role);
        return new(db, new DrAccessScope(db, user), user, null, lodging);
    }

    private static PersonDto Person(int lodgingHotel, string last = "Stone", DateOnly? departed = null) =>
        new(FirstName: "Sam", LastName: last, DepartedOn: departed, LodgingHotelId: lodgingHotel);

    private static int? StatusOf(object? result) => (result as ObjectResult)?.StatusCode ?? (result as StatusCodeResult)?.StatusCode;

    [Fact]
    public async Task Scenario_220_an_admin_saves_a_tidied_address_and_a_plain_or_odd_one_is_refused()
    {
        var db = TestDbContextFactory.Create();
        var settings = new LodgingSettingsController(db, Client(db, new FakeLodging()));

        Assert.Equal(400, StatusOf((await settings.Update(new(true, " "), default)).Result));
        foreach (var bad in new[] { "http://lodging.example.org", "lodging.example.org", "https://me:pw@lodging.example.org", "https://lodging.example.org/api?x=1", "ftp://lodging.example.org" })
            Assert.Equal(400, StatusOf((await settings.Update(new(true, bad), default)).Result));
        Assert.Empty(db.AppSettings.Where(s => s.Key == AppSettingKeys.LodgingApiUrl));

        Assert.Equal(new LodgingSettingsDto(true, "https://lodging.example.org/api", true), (await settings.Update(new(true, " https://lodging.example.org/ "), default)).Value);
        Assert.Equal("http://localhost:5014/api", (await settings.Update(new(true, "http://localhost:5014/api/"), default)).Value!.ApiUrl);
        Assert.Equal(new LodgingSettingsDto(true, "http://localhost:5014/api", true), (await settings.Get(default)).Value);
    }

    [Theory]
    [InlineData(AppRole.FullAccess)]
    [InlineData(AppRole.Viewer)]
    [InlineData(AppRole.DrUser)]
    [InlineData(AppRole.Logistics)]
    public async Task Scenario_220_only_an_admin_reads_changes_or_tests_the_setting(AppRole role)
    {
        foreach (var action in new[] { nameof(LodgingSettingsController.Get), nameof(LodgingSettingsController.Update), nameof(LodgingSettingsController.Test) })
            await PolicyAssert.Forbids(role, typeof(LodgingSettingsController), action);
    }

    [Fact]
    public async Task Scenario_221_the_test_sends_the_key_and_says_whether_it_was_accepted()
    {
        var db = await SeededAsync(enabled: false);
        var lodging = new FakeLodging(HttpStatusCode.NoContent, "");

        var answer = (await new LodgingSettingsController(db, Client(db, lodging)).Test(default)).Value!;

        Assert.True(answer.Ok);
        var asked = Assert.Single(lodging.Asked);
        Assert.Equal("https://lodging.example.org/api/integrations/status", asked.RequestUri!.ToString());
        Assert.Equal(Key, Assert.Single(asked.Headers.GetValues(LodgingHotelsClient.KeyHeader)));
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, "refused this app's key")]
    [InlineData(HttpStatusCode.NotFound, "Check the API address")]
    [InlineData(HttpStatusCode.Redirect, "(302)")]
    [InlineData(HttpStatusCode.InternalServerError, "(500)")]
    public async Task Scenario_221_a_refused_call_says_why_without_the_key(HttpStatusCode status, string says)
    {
        var db = await SeededAsync();
        var answer = (await new LodgingSettingsController(db, Client(db, new FakeLodging(status, ""))).Test(default)).Value!;
        Assert.False(answer.Ok);
        Assert.Contains(says, answer.Message);
        Assert.DoesNotContain(Key, answer.Message);
    }

    [Theory]
    [InlineData(null)]
    [InlineData(AppSecrets.Placeholder)]
    public async Task Scenario_221_with_no_key_nothing_is_sent(string? key)
    {
        var db = await SeededAsync();
        var lodging = new FakeLodging();
        Assert.Contains("key", await Client(db, lodging, key).TestAsync());
        Assert.Empty(lodging.Asked);
    }

    [Fact]
    public async Task Scenario_222_the_DRs_own_hotels_are_offered_without_the_ones_already_here()
    {
        var db = await SeededAsync();
        var lodging = new FakeLodging();

        var offered = (await Hotels(db, Client(db, lodging)).Lodging(await DrAsync(db, SeedScenarios.TornadoDr), default)).Value!;

        // "Comfort Inn Suites" in Mayfield was typed in here, so only the other one is new.
        Assert.Equal([new LodgingChoiceDto(51, "Lakeside Lodge", "Benton")], offered.Hotels);
        Assert.EndsWith($"?drNumber={SeedScenarios.TornadoDr}", Assert.Single(lodging.Asked).RequestUri!.ToString());
    }

    [Fact]
    public async Task Scenario_222_the_sample_data_has_a_hotel_that_came_from_Lodging()
    {
        var db = await SeededAsync(enabled: false);
        var hotels = (await Hotels(db, Client(db, new FakeLodging())).GetAll(await DrAsync(db, SeedScenarios.TornadoDr), default)).Value!;
        Assert.Equal("Holiday Inn Express", Assert.Single(hotels, h => h.FromLodging).Name);
    }

    [Fact]
    public async Task Scenario_223_picking_one_copies_it_once_and_a_typed_in_match_is_used_as_it_is()
    {
        var db = await SeededAsync();
        var dr = await DrAsync(db, SeedScenarios.TornadoDr);
        var before = await db.Hotels.CountAsync();
        var roster = Roster(db, Client(db, new FakeLodging()));

        var first = (PersonDto)((OkObjectResult)await roster.Create(dr, Person(51), default)).Value!;
        var second = (PersonDto)((OkObjectResult)await roster.Create(dr, Person(51, "Reed"), default)).Value!;
        var typed = (PersonDto)((OkObjectResult)await roster.Create(dr, Person(52, "Lane"), default)).Value!;

        Assert.Equal(before + 1, await db.Hotels.CountAsync());
        Assert.Equal(first.HotelId, second.HotelId);
        var copy = await db.Hotels.SingleAsync(h => h.Id == first.HotelId);
        Assert.Equal((dr, "Lakeside Lodge", "9 Shore Road", "Benton", "KY", "555-0151"), (copy.DisasterResponseId, copy.Name, copy.AddressLine1, copy.City, copy.State, copy.Phone));
        Assert.Equal("Comfort Inn Suites", (await db.Hotels.SingleAsync(h => h.Id == typed.HotelId)).Name);
    }

    [Fact]
    public async Task Scenario_224_a_hotel_not_on_this_DR_or_not_readable_is_refused_and_nothing_is_saved()
    {
        var db = await SeededAsync();
        var dr = await DrAsync(db, SeedScenarios.TornadoDr);
        var (people, hotels) = (await db.Staff.CountAsync(), await db.Hotels.CountAsync());

        Assert.Equal(409, StatusOf(await Roster(db, Client(db, new FakeLodging())).Create(dr, Person(999), default)));
        Assert.Equal(409, StatusOf(await Roster(db, Client(db, new FakeLodging(fails: new HttpRequestException("down")))).Create(dr, Person(51), default)));

        Assert.Equal((people, hotels), (await db.Staff.CountAsync(), await db.Hotels.CountAsync()));
    }

    [Fact]
    public async Task Scenario_225_when_Lodging_is_down_slow_or_does_not_know_the_DR_there_is_a_message_not_an_error()
    {
        var db = await SeededAsync();
        async Task<LodgingChoicesDto> Ask(FakeLodging lodging) => (await Hotels(db, Client(db, lodging)).Lodging(await DrAsync(db, SeedScenarios.TornadoDr), default)).Value!;

        Assert.Contains("could not be reached", (await Ask(new(fails: new HttpRequestException("down")))).Problem);
        Assert.Contains("could not be reached", (await Ask(new(fails: new TaskCanceledException("timeout")))).Problem);
        Assert.Contains("cannot read", (await Ask(new(body: "<html>"))).Problem);
        Assert.Contains("no Disaster Response 466-22", (await Ask(new(body: """{"drFound":false,"hotels":[]}"""))).Problem);
    }

    [Fact]
    public async Task Scenario_226_switched_off_nothing_is_asked_and_a_pick_is_refused()
    {
        var db = await SeededAsync(enabled: false);
        var dr = await DrAsync(db, SeedScenarios.TornadoDr);
        var lodging = new FakeLodging();

        var offered = (await Hotels(db, Client(db, lodging)).Lodging(dr, default)).Value!;
        Assert.Equal((false, 0, (string?)null), (offered.Enabled, offered.Hotels.Count, offered.Problem));
        Assert.Equal(409, StatusOf(await Roster(db, Client(db, lodging)).Create(dr, Person(51), default)));
        Assert.Empty(lodging.Asked);
    }

    [Theory]
    [InlineData(AppRole.FullAccess, true, false)]
    [InlineData(AppRole.FullAccess, false, true)]
    [InlineData(AppRole.Admin, true, true)]
    public async Task Scenario_227_while_Lodging_is_on_only_an_admin_adds_or_changes_a_hotel(AppRole role, bool enabled, bool allowed)
    {
        var db = await SeededAsync(enabled);
        var dr = await DrAsync(db, SeedScenarios.TornadoDr);
        var hotels = Hotels(db, Client(db, new FakeLodging(fails: new HttpRequestException("down"))), role); // on is on, even when Lodging is down
        var existing = await db.Hotels.AsNoTracking().FirstAsync(h => h.DisasterResponseId == dr);

        Assert.Equal(allowed, (await hotels.Rules(dr, default)).Value!.CanAddAndChange);
        Assert.Equal(allowed ? 200 : 403, StatusOf(await hotels.Create(dr, new HotelDto(Name: "Typed In"), default)));
        Assert.Equal(allowed ? 200 : 403, StatusOf(await hotels.Update(dr, existing.Id, new HotelDto(Name: "Renamed"), default)));
        Assert.Equal(allowed, await db.Hotels.AnyAsync(h => h.Name == "Typed In"));
        Assert.Equal(allowed ? "Renamed" : existing.Name, (await db.Hotels.AsNoTracking().SingleAsync(h => h.Id == existing.Id)).Name);
    }

    [Fact]
    public async Task Scenario_227_full_access_still_picks_a_Lodging_hotel_for_a_person()
    {
        var db = await SeededAsync();
        var dr = await DrAsync(db, SeedScenarios.TornadoDr);
        var saved = (PersonDto)((OkObjectResult)await Roster(db, Client(db, new FakeLodging()), AppRole.FullAccess).Create(dr, Person(51), default)).Value!;
        Assert.Equal("Lakeside Lodge", (await db.Hotels.SingleAsync(h => h.Id == saved.HotelId)).Name);
    }

    [Theory]
    [InlineData(AppRole.DrUser, 404)]     // not assigned to this DR
    [InlineData(AppRole.Logistics, 403)]  // no staffing screens
    public async Task Scenario_226_nobody_reads_hotels_for_a_DR_they_may_not_use(AppRole role, int status)
    {
        var db = await SeededAsync();
        var lodging = new FakeLodging();
        Assert.Equal(status, StatusOf((await Hotels(db, Client(db, lodging), role).Lodging(await DrAsync(db, SeedScenarios.WildfireDr), default)).Result));
        Assert.Empty(lodging.Asked);
    }
}
