namespace Dims.Api.Services;

/// <summary>
/// Upload guard shared by every endpoint that accepts a file (documents, vendor and shipper import files). An extension is only trusted
/// when the file starts with the bytes that extension promises, so a renamed script or HTML page is refused.
/// </summary>
public static class UploadSignature
{
    /// <summary>True when the file starts with the magic bytes its extension promises.</summary>
    public static bool HasExpectedSignature(string extension, ReadOnlySpan<byte> header) => extension.ToLowerInvariant() switch
    {
        ".pdf" => header.StartsWith("%PDF-"u8),
        ".png" => header.StartsWith(new byte[] { 0x89, 0x50, 0x4E, 0x47 }),
        ".docx" or ".xlsx" => header.StartsWith(new byte[] { 0x50, 0x4B, 0x03, 0x04 }),
        ".doc" => header.StartsWith(new byte[] { 0xD0, 0xCF, 0x11, 0xE0 }),
        _ => false,
    };
}
