using System.Security.Cryptography;
using Dims.Application.Abstractions;
using Microsoft.AspNetCore.DataProtection;

namespace Dims.Api.Services;

/// <summary>
/// <see cref="ISecretProtector"/> on ASP.NET Core Data Protection. The key ring is kept outside the database (a private blob in
/// Azure, a local folder in development), so the database alone cannot decrypt the stored secrets.
/// </summary>
public sealed class DataProtectionSecretProtector : ISecretProtector
{
    public const string Purpose = "Tims.AppSettingSecrets.v1";

    private readonly IDataProtector _protector;
    private readonly ILogger<DataProtectionSecretProtector> _logger;

    public DataProtectionSecretProtector(IDataProtectionProvider provider, ILogger<DataProtectionSecretProtector> logger)
    {
        _protector = provider.CreateProtector(Purpose);
        _logger = logger;
    }

    public string Protect(string plaintext)
    {
        if (plaintext.Length == 0 || SecretValue.IsProtected(plaintext)) return plaintext;
        return SecretValue.Prefix + _protector.Protect(plaintext);
    }

    public string Unprotect(string stored)
    {
        if (!SecretValue.IsProtected(stored)) return stored;
        try
        {
            return _protector.Unprotect(stored[SecretValue.Prefix.Length..]);
        }
        catch (CryptographicException ex)
        {
            _logger.LogError(ex, "A stored secret setting could not be decrypted (was the Data Protection key ring lost?); treating it as not set. Re-enter it on the Settings page.");
            return string.Empty;
        }
    }
}
