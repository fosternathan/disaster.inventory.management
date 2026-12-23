using Azure.Storage.Blobs;
using Dims.Application.Abstractions;

namespace Dims.Infrastructure.Services;

public sealed class AzureBlobDocumentStorageService : IDocumentStorageService
{
    private readonly BlobContainerClient _container;

    public AzureBlobDocumentStorageService(BlobServiceClient serviceClient, string containerName)
    {
        _container = serviceClient.GetBlobContainerClient(containerName);
    }

    public async Task<string> SaveAsync(int ownerId, string fileName, Stream content, CancellationToken ct)
    {
        var safeName = Path.GetFileName(fileName);
        var storagePath = $"{ownerId}/{Guid.NewGuid():N}-{safeName}";
        await _container.GetBlobClient(storagePath).UploadAsync(content, overwrite: true, cancellationToken: ct);
        return storagePath;
    }

    public async Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct)
    {
        var response = await _container.GetBlobClient(Validate(storagePath)).DownloadStreamingAsync(cancellationToken: ct);
        return response.Value.Content;
    }

    public async Task DeleteAsync(string storagePath, CancellationToken ct)
    {
        await _container.GetBlobClient(Validate(storagePath)).DeleteIfExistsAsync(cancellationToken: ct);
    }

    private static string Validate(string storagePath)
    {
        if (string.IsNullOrWhiteSpace(storagePath) || storagePath.StartsWith('/') ||
            storagePath.Split('/').Any(segment => segment is ".." or "."))
        {
            throw new InvalidOperationException("Invalid document storage path.");
        }

        return storagePath;
    }
}
