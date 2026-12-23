using Dims.Application.Abstractions;
using Microsoft.Extensions.Hosting;

namespace Dims.Infrastructure.Services;

public class LocalDiskDocumentStorageService : IDocumentStorageService
{
    private readonly string _root;

    public LocalDiskDocumentStorageService(IHostEnvironment env)
    {
        _root = Path.Combine(env.ContentRootPath, "App_Data", "documents");
        Directory.CreateDirectory(_root);
    }

    public async Task<string> SaveAsync(int ownerId, string fileName, Stream content, CancellationToken ct)
    {
        // A Windows-style name ("..\\x.txt") must be reduced on any host, and Linux treats a backslash as an ordinary character.
        var safeName = Path.GetFileName(fileName.Replace('\\', '/'));
        var storagePath = Path.Combine(ownerId.ToString(), $"{Guid.NewGuid():N}-{safeName}");
        var fullPath = Path.Combine(_root, storagePath);

        Directory.CreateDirectory(Path.GetDirectoryName(fullPath)!);
        await using var fileStream = File.Create(fullPath);
        await content.CopyToAsync(fileStream, ct);

        return storagePath;
    }

    public Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct)
    {
        Stream stream = File.OpenRead(ResolveAndValidate(storagePath));
        return Task.FromResult(stream);
    }

    public Task DeleteAsync(string storagePath, CancellationToken ct)
    {
        var fullPath = ResolveAndValidate(storagePath);
        if (File.Exists(fullPath)) File.Delete(fullPath);
        return Task.CompletedTask;
    }

    // storagePath is server-generated (never user input) — this guards against a
    // future caller accidentally passing something path-traversal-shaped anyway.
    private string ResolveAndValidate(string storagePath)
    {
        var fullPath = Path.GetFullPath(Path.Combine(_root, storagePath.Replace('\\', Path.DirectorySeparatorChar)));
        if (!fullPath.StartsWith(_root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Invalid storage path.");
        return fullPath;
    }
}
