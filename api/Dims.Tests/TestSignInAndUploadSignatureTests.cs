using Dims.Api.Services;
using Dims.Api.Controllers;

namespace Dims.Tests;

public class TestSignInAndUploadSignatureTests
{
    [Theory]
    [InlineData(null, "anything-at-all-here")]
    [InlineData("", "")]
    [InlineData("short", "short")]                                  // a configured key under 16 characters is never accepted
    [InlineData("a-long-enough-test-key-1", null)]
    [InlineData("a-long-enough-test-key-1", "")]
    [InlineData("a-long-enough-test-key-1", "a-long-enough-test-key-2")]
    public void The_test_sign_in_key_is_refused_unless_configured_and_identical(string? configured, string? presented) =>
        Assert.False(TestDataController.KeyMatches(configured, presented));

    [Fact]
    public void The_test_sign_in_key_is_accepted_when_identical() =>
        Assert.True(TestDataController.KeyMatches("a-long-enough-test-key-1", "a-long-enough-test-key-1"));

    [Theory]
    [InlineData(".pdf", new byte[] { 0x25, 0x50, 0x44, 0x46, 0x2D, 0x31 })]
    [InlineData(".PNG", new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A })]
    [InlineData(".docx", new byte[] { 0x50, 0x4B, 0x03, 0x04, 0x14 })]
    [InlineData(".xlsx", new byte[] { 0x50, 0x4B, 0x03, 0x04, 0x14 })]
    [InlineData(".doc", new byte[] { 0xD0, 0xCF, 0x11, 0xE0, 0xA1 })]
    public void A_file_whose_contents_match_its_extension_is_accepted(string extension, byte[] header) =>
        Assert.True(UploadSignature.HasExpectedSignature(extension, header));

    [Theory]
    [InlineData(".pdf", "<html><script>")]
    [InlineData(".png", "%PDF-1.7")]
    [InlineData(".docx", "MZ\u0090\u0000")]
    [InlineData(".exe", "MZ")]
    [InlineData(".pdf", "")]
    public void A_file_whose_contents_do_not_match_its_extension_is_refused(string extension, string text) =>
        Assert.False(UploadSignature.HasExpectedSignature(extension, System.Text.Encoding.Latin1.GetBytes(text)));
}
