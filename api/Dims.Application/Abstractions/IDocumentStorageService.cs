namespace Dims.Application.Abstractions;

/// <summary>
/// Stores uploaded document bytes somewhere durable. Local-disk-backed
/// for now (see README "local-first"); swap for Azure Blob Storage later
/// without touching callers — they only ever see the opaque storage path this
/// returns, never a real filesystem path.
/// </summary>
public interface IDocumentStorageService
{
    Task<string> SaveAsync(int ownerId, string fileName, Stream content, CancellationToken ct);
    Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct);
    Task DeleteAsync(string storagePath, CancellationToken ct);
}
