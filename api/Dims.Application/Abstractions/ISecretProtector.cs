namespace Dims.Application.Abstractions;

/// <summary>
/// Encrypts secret settings (SMTP password, mailbox password, signing API key) before they are stored in the database, so a
/// copy of the database alone does not expose them. Stored values carry <see cref="SecretValue.Prefix"/>.
/// </summary>
public interface ISecretProtector
{
    /// <summary>Encrypts a plain value. Empty stays empty, and an already-protected value is returned unchanged.</summary>
    string Protect(string plaintext);

    /// <summary>
    /// Decrypts a stored value. A value without the prefix is legacy plaintext and is returned as is. A protected value that
    /// cannot be decrypted (for example the key ring was lost) comes back empty, as if the setting had not been set.
    /// </summary>
    string Unprotect(string stored);
}

public static class SecretValue
{
    public const string Prefix = "enc:v1:";

    public static bool IsProtected(string value) => value.StartsWith(Prefix, StringComparison.Ordinal);
}
