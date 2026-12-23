using Microsoft.AspNetCore.Mvc;
using Dims.Api.Controllers;
using Dims.Domain.Entities;

namespace Dims.Tests;

public class BrandingControllerTests
{
    // 1x1 transparent PNG.
    private const string Png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

    [Fact]
    public async Task No_logo_is_set_by_default()
    {
        using var db = TestDbContextFactory.Create();
        var result = await new BrandingController(db).Get(default);
        Assert.Null(result.Value!.LogoDataUrl);
    }

    [Fact]
    public async Task An_uploaded_logo_is_stored_and_returned()
    {
        using var db = TestDbContextFactory.Create();
        var controller = new BrandingController(db);

        var set = await controller.SetLogo(new BrandingController.SetLogoDto(Png), default);

        Assert.Equal(Png, set.Value!.LogoDataUrl);
        Assert.Equal(Png, (await controller.Get(default)).Value!.LogoDataUrl);
    }

    [Fact]
    public async Task Replacing_the_logo_keeps_a_single_setting_row()
    {
        using var db = TestDbContextFactory.Create();
        var controller = new BrandingController(db);
        await controller.SetLogo(new BrandingController.SetLogoDto(Png), default);
        await controller.SetLogo(new BrandingController.SetLogoDto(Png), default);

        Assert.Single(db.AppSettings.Where(s => s.Key == AppSettingKeys.HeaderLogo));
    }

    [Fact]
    public async Task Resetting_goes_back_to_the_default_logo()
    {
        using var db = TestDbContextFactory.Create();
        var controller = new BrandingController(db);
        await controller.SetLogo(new BrandingController.SetLogoDto(Png), default);

        var reset = await controller.ResetLogo(default);

        Assert.Null(reset.Value!.LogoDataUrl);
        Assert.Null((await controller.Get(default)).Value!.LogoDataUrl);
    }

    [Fact]
    public async Task The_audit_log_does_not_hold_the_image()
    {
        using var db = TestDbContextFactory.Create();
        await new BrandingController(db).SetLogo(new BrandingController.SetLogoDto(Png), default);

        Assert.DoesNotContain(db.AuditLog, a => (a.NewValue ?? string.Empty).Contains("base64"));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("https://example.org/logo.png")]
    [InlineData("data:image/svg+xml;base64,PHN2Zy8+")]
    [InlineData("data:image/png;base64,not base64!")]
    [InlineData("data:image/png;base64,AAAA")]
    [InlineData("data:image/jpeg;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==")]
    public async Task A_logo_that_is_not_a_real_png_jpeg_or_webp_is_refused(string? dataUrl)
    {
        using var db = TestDbContextFactory.Create();
        var result = await new BrandingController(db).SetLogo(new BrandingController.SetLogoDto(dataUrl), default);

        Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Empty(db.AppSettings.Where(s => s.Key == AppSettingKeys.HeaderLogo));
    }

    [Fact]
    public void A_logo_over_the_size_limit_is_refused()
    {
        var big = "data:image/png;base64," + Convert.ToBase64String([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, .. new byte[BrandingController.MaxLogoBytes]]);

        Assert.False(BrandingController.TryValidateLogo(big, out var error));
        Assert.Contains("smaller than", error);
    }

    [Fact]
    public void Only_an_admin_can_change_the_logo()
    {
        foreach (var method in new[] { nameof(BrandingController.SetLogo), nameof(BrandingController.ResetLogo) })
        {
            var attribute = typeof(BrandingController).GetMethod(method)!
                .GetCustomAttributes(typeof(Microsoft.AspNetCore.Authorization.AuthorizeAttribute), false)
                .Cast<Microsoft.AspNetCore.Authorization.AuthorizeAttribute>().Single();
            Assert.Equal("Admin", attribute.Policy);
        }
    }
}
