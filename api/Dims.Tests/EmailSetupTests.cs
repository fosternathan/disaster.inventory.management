using Azure.Core;
using Dims.Domain.Entities;
using Dims.Domain.Secrets;
using Dims.Infrastructure.Persistence;
using Dims.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

namespace Dims.Tests;

public class EmailSettingsSeederTests
{
    private static async Task<string?> ValueAsync(ApplicationDbContext db, string key) =>
        (await db.AppSettings.AsNoTracking().SingleOrDefaultAsync(s => s.Key == key))?.Value;

    [Fact]
    public async Task Nothing_is_written_when_no_sender_is_configured()
    {
        await using var db = TestDbContextFactory.Create();

        Assert.False(await EmailSettingsSeeder.EnsureAsync(db, "  "));

        Assert.Empty(db.AppSettings);
    }

    [Fact]
    public async Task The_sender_is_seeded_and_no_mailbox_or_smtp_settings_are_written_to_the_database()
    {
        await using var db = TestDbContextFactory.Create();

        Assert.True(await EmailSettingsSeeder.EnsureAsync(db, " lodging@x.org "));

        Assert.Equal("lodging@x.org", await ValueAsync(db, AppSettingKeys.EmailFrom));
        Assert.Equal(1, db.AppSettings.Count());
    }

    [Fact]
    public async Task An_admin_entered_sender_is_never_replaced_but_a_blank_one_is_filled()
    {
        await using var db = TestDbContextFactory.Create();
        db.AppSettings.Add(new AppSetting { Key = AppSettingKeys.EmailFrom, Value = "me@example.org" });
        await db.SaveChangesAsync();

        await EmailSettingsSeeder.EnsureAsync(db, "lodging@x.org");
        Assert.Equal("me@example.org", await ValueAsync(db, AppSettingKeys.EmailFrom));

        db.AppSettings.Single().Value = "";
        await db.SaveChangesAsync();
        await EmailSettingsSeeder.EnsureAsync(db, "lodging@x.org");
        Assert.Equal("lodging@x.org", await ValueAsync(db, AppSettingKeys.EmailFrom));
    }

    [Fact]
    public async Task Running_twice_changes_nothing_the_second_time()
    {
        await using var db = TestDbContextFactory.Create();
        await EmailSettingsSeeder.EnsureAsync(db, "lodging@x.org");

        Assert.False(await EmailSettingsSeeder.EnsureAsync(db, "lodging@x.org"));
    }

    [Fact]
    public void The_mailbox_and_smtp_settings_are_not_known_database_settings()
    {
        var keys = AppSettingKeys.Known.Select(k => k.Key).ToList();

        foreach (var key in new[] { "EmailSmtpHost", "EmailSmtpPort" })
            Assert.DoesNotContain(key, keys);
    }

    [Fact]
    public void Every_moved_setting_has_a_key_vault_secret_name()
    {
        var configKeys = AppSecrets.KeyVaultMap.Select(m => m.ConfigKey).ToList();

        Assert.Contains(AppSecrets.EmailSmtpHost, configKeys);
        Assert.All(AppSecrets.KeyVaultMap, m => Assert.Matches("^[A-Za-z0-9-]+$", m.SecretName));
    }
}
