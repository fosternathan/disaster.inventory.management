using Azure.Storage.Blobs;
using Dims.Api.Services;
using Dims.Infrastructure.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;

namespace Dims.Tests;

public sealed class LocalDiskDocumentStorageTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "dims-storage-" + Guid.NewGuid().ToString("N"));

    private sealed class FakeEnvironment(string root) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Test";
        public string ApplicationName { get; set; } = "Tests";
        public string ContentRootPath { get; set; } = root;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    private LocalDiskDocumentStorageService Create() => new(new FakeEnvironment(_root));

    private static MemoryStream Bytes(string text) => new(System.Text.Encoding.UTF8.GetBytes(text));

    [Fact]
    public async Task Saved_bytes_can_be_read_back_under_the_contract_folder()
    {
        var storage = Create();

        var path = await storage.SaveAsync(42, "terms.pdf", Bytes("hello"), default);

        Assert.StartsWith("42" + Path.DirectorySeparatorChar, path);
        Assert.EndsWith("-terms.pdf", path);
        await using var read = await storage.OpenReadAsync(path, default);
        using var reader = new StreamReader(read);
        Assert.Equal("hello", await reader.ReadToEndAsync());
    }

    [Fact]
    public async Task The_file_name_is_reduced_to_its_last_segment()
    {
        var path = await Create().SaveAsync(1, "..\\..\\evil.txt", Bytes("x"), default);

        Assert.DoesNotContain("..", path);
        Assert.EndsWith("-evil.txt", path);
    }

    [Fact]
    public async Task Two_saves_of_the_same_name_do_not_overwrite_each_other()
    {
        var storage = Create();

        var first = await storage.SaveAsync(1, "a.txt", Bytes("one"), default);
        var second = await storage.SaveAsync(1, "a.txt", Bytes("two"), default);

        Assert.NotEqual(first, second);
    }

    [Fact]
    public async Task Delete_removes_the_file_and_tolerates_a_missing_one()
    {
        var storage = Create();
        var path = await storage.SaveAsync(1, "a.txt", Bytes("x"), default);

        await storage.DeleteAsync(path, default);
        await storage.DeleteAsync(path, default);

        await Assert.ThrowsAsync<FileNotFoundException>(() => storage.OpenReadAsync(path, default));
    }

    [Theory]
    [InlineData("..\\outside.txt")]
    [InlineData("../outside.txt")]
    [InlineData("1\\..\\..\\outside.txt")]
    public async Task A_path_that_escapes_the_storage_folder_is_refused(string storagePath)
    {
        var storage = Create();

        await Assert.ThrowsAsync<InvalidOperationException>(() => storage.OpenReadAsync(storagePath, default));
        await Assert.ThrowsAsync<InvalidOperationException>(() => storage.DeleteAsync(storagePath, default));
    }

    public void Dispose()
    {
        if (Directory.Exists(_root)) Directory.Delete(_root, recursive: true);
    }
}

public class AzureBlobDocumentStorageTests
{
    // No network is touched: the path is validated before any blob call is made.
    private static AzureBlobDocumentStorageService Create() =>
        new(new BlobServiceClient(new Uri("https://example.invalid/")), "contract-documents");

    [Theory]
    [InlineData("")]
    [InlineData("  ")]
    [InlineData("/rooted/file.pdf")]
    [InlineData("1/../2/file.pdf")]
    [InlineData("./file.pdf")]
    public async Task An_unsafe_storage_path_is_refused(string storagePath)
    {
        var storage = Create();

        await Assert.ThrowsAsync<InvalidOperationException>(() => storage.OpenReadAsync(storagePath, default));
        await Assert.ThrowsAsync<InvalidOperationException>(() => storage.DeleteAsync(storagePath, default));
    }
}

public class KeyVaultSecretLoaderTests
{
    [Fact]
    public void Nothing_is_loaded_and_no_problem_reported_when_no_vault_is_configured()
    {
        var configuration = new ConfigurationManager();

        var problems = KeyVaultSecretLoader.Load(configuration);

        Assert.Empty(problems);
        Assert.Null(configuration["DocumentSigning:ApiKey"]);
    }
}
