using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using static Dims.Tests.Results;

namespace Dims.Tests;

public class SettingsControllerTests
{
    [Fact]
    public async Task Admin_listing_returns_every_seeded_setting_once_sorted_by_key()
    {
        await using var db = TestDbContextFactory.Create();
        await AppSettingsSeeder.EnsureKnownAsync(db); // the API seeds the known settings at startup
        var controller = new SettingsController(db, new TestCurrentUser(AppRole.Admin));

        var first = ValueOf(await controller.GetAll(default));
        var second = ValueOf(await controller.GetAll(default));

        Assert.Equal(AppSettingKeys.Known.Count, first.Count);
        Assert.Equal(first.Select(s => s.Key), AppSettingKeys.Known.Select(k => k.Key).OrderBy(k => k, StringComparer.OrdinalIgnoreCase));
        Assert.Equal(first.Count, second.Count); // idempotent: no duplicates on a second load
    }

    [Fact]
    public async Task Every_known_setting_has_a_display_name_that_is_returned_in_the_listing()
    {
        await using var db = TestDbContextFactory.Create();
        await AppSettingsSeeder.EnsureKnownAsync(db); // the API seeds the known settings at startup
        var controller = new SettingsController(db, new TestCurrentUser(AppRole.Admin));

        var items = ValueOf(await controller.GetAll(default));

        Assert.All(AppSettingKeys.Known, k => Assert.False(string.IsNullOrWhiteSpace(k.DisplayName), $"{k.Key} needs a display name"));
        Assert.Equal(AppSettingKeys.Known.Select(k => k.DisplayName).Distinct().Count(), AppSettingKeys.Known.Count); // unique, so rows are distinguishable
        Assert.Equal("Email From", items.Single(s => s.Key == AppSettingKeys.EmailFrom).DisplayName);
        Assert.Equal("SomethingNew", AppSettingKeys.DisplayNameFor("SomethingNew")); // unknown keys fall back to the key
    }

    [Fact]
    public async Task Admin_can_update_a_value_and_the_change_is_audited()
    {
        await using var db = TestDbContextFactory.Create();
        await AppSettingsSeeder.EnsureKnownAsync(db); // the API seeds the known settings at startup
        var controller = new SettingsController(db, new TestCurrentUser(AppRole.Admin));
        var setting = ValueOf(await controller.GetAll(default)).Single(s => s.Key == AppSettingKeys.EmailFrom);

        var result = await controller.Update(setting.Id, new UpdateAppSettingDto("  ops@example.org "), default);

        Assert.Equal("ops@example.org", ValueOf(result).Value);
        Assert.Contains(db.AuditLog, a => a.EntityName == nameof(AppSetting) && a.FieldName == nameof(AppSetting.Value)
            && a.ChangeType == "Modified" && a.NewValue == "ops@example.org" && a.ChangedBy == "unit-test");
    }

    [Fact]
    public async Task Updating_an_unknown_setting_is_404()
    {
        await using var db = TestDbContextFactory.Create();
        var controller = new SettingsController(db, new TestCurrentUser(AppRole.Admin));

        Assert.Equal(404, StatusOf(await controller.Update(999, new UpdateAppSettingDto("x"), default)));
    }

    [Theory]
    [InlineData(AppRole.FullAccess)]
    [InlineData(AppRole.Viewer)]
    public async Task Non_admins_cannot_read_or_change_settings(AppRole role)
    {
        await using var db = TestDbContextFactory.Create();
        var controller = new SettingsController(db, new TestCurrentUser(role));

        await PolicyAssert.Forbids(role, typeof(SettingsController), nameof(SettingsController.GetAll));
        await PolicyAssert.Forbids(role, typeof(SettingsController), nameof(SettingsController.Update));
    }
}

public class AuditLogsControllerTests
{
    [Fact]
    public async Task Admin_gets_newest_entries_first()
    {
        await using var db = TestDbContextFactory.Create();
        var hotel = Seed.DisasterResponse(db, name: "Old Name");
        hotel.Name = "New Name";
        await db.SaveChangesAsync();
        var controller = new AuditLogsController(db, new TestCurrentUser(AppRole.Admin));

        var logs = ValueOf(await controller.Get(default, default, default));

        Assert.NotEmpty(logs);
        Assert.Equal(logs.OrderByDescending(l => l.ChangedAtUtc).ThenByDescending(l => l.Id).Select(l => l.Id), logs.Select(l => l.Id));
        Assert.Contains(logs, l => l.EntityName == nameof(DisasterResponse) && l.ChangeType == "Modified" && l.NewValue == "New Name");
    }

    [Fact]
    public async Task Take_limits_results_and_is_clamped_to_at_least_one()
    {
        await using var db = TestDbContextFactory.Create();
        Seed.DisasterResponse(db, "100-26");
        Seed.DisasterResponse(db, "200-26");
        var controller = new AuditLogsController(db, new TestCurrentUser(AppRole.Admin));

        Assert.Single(ValueOf(await controller.Get(1, default, default)));
        Assert.Single(ValueOf(await controller.Get(-5, default, default)));
    }

    [Fact]
    public async Task SinceUtc_excludes_older_entries()
    {
        await using var db = TestDbContextFactory.Create();
        Seed.DisasterResponse(db);
        var controller = new AuditLogsController(db, new TestCurrentUser(AppRole.Admin));

        var logs = ValueOf(await controller.Get(100, DateTime.UtcNow.AddHours(1), default));

        Assert.Empty(logs);
    }

    [Theory]
    [InlineData(AppRole.FullAccess)]
    [InlineData(AppRole.Viewer)]
    public async Task Non_admins_are_forbidden(AppRole role)
    {
        await using var db = TestDbContextFactory.Create();
        var controller = new AuditLogsController(db, new TestCurrentUser(role));

        await PolicyAssert.Forbids(role, typeof(AuditLogsController), nameof(AuditLogsController.Get));
    }
}

public class AppSettingsSeederTests
{
    [Fact]
    public async Task Seeding_adds_every_missing_known_setting_once_and_keeps_existing_values()
    {
        await using var db = TestDbContextFactory.Create();
        db.AppSettings.Add(new AppSetting { Key = AppSettingKeys.EmailFrom, Value = "ops@example.org", Description = "x" });
        await db.SaveChangesAsync();

        var added = await AppSettingsSeeder.EnsureKnownAsync(db);
        var addedAgain = await AppSettingsSeeder.EnsureKnownAsync(db);

        Assert.Equal(AppSettingKeys.Known.Count - 1, added);
        Assert.Equal(0, addedAgain);
        Assert.Equal(AppSettingKeys.Known.Count, db.AppSettings.Count());
        Assert.Equal("ops@example.org", db.AppSettings.Single(s => s.Key == AppSettingKeys.EmailFrom).Value);
    }

    [Fact]
    public async Task Listing_the_settings_does_not_write_to_the_database()
    {
        await using var db = TestDbContextFactory.Create();
        var controller = new SettingsController(db, new TestCurrentUser(AppRole.Admin));

        Assert.Empty(ValueOf(await controller.GetAll(default)));
        Assert.Empty(db.AppSettings);
    }
}
