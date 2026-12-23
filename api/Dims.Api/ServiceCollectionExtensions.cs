using Azure.Identity;
using Azure.Storage.Blobs;
using Dims.Application.Abstractions;
using Dims.Infrastructure.Services;
using Microsoft.AspNetCore.DataProtection;

namespace Dims.Api;

/// <summary>Service registration grouped by concern, so <c>Program.cs</c> reads as a list of what the API is made of.</summary>
public static class ServiceCollectionExtensions
{
    private static bool UsesAzureBlob(IConfiguration configuration) => configuration["Storage:Provider"] == "AzureBlob";

    private static string BlobServiceUri(IConfiguration configuration) =>
        configuration["Storage:BlobServiceUri"]
        ?? throw new InvalidOperationException("Storage:BlobServiceUri is required when Storage:Provider is AzureBlob.");

    /// <summary>
    /// Data Protection encrypts any secret setting stored in the database. The key ring lives outside the database: a private blob
    /// next to the documents in Azure (managed identity), a local folder in development.
    /// </summary>
    public static IServiceCollection AddDimsDataProtection(this IServiceCollection services, IConfiguration configuration, IHostEnvironment environment)
    {
        // The old name is kept on purpose (here and in the protector's purpose): changing it makes values already encrypted unreadable.
        var dataProtection = services.AddDataProtection().SetApplicationName("Tims");
        if (UsesAzureBlob(configuration))
            dataProtection.PersistKeysToAzureBlobStorage(new Uri($"{BlobServiceUri(configuration).TrimEnd('/')}/dataprotection/keys.xml"), new DefaultAzureCredential());
        else
            dataProtection.PersistKeysToFileSystem(new DirectoryInfo(Path.Combine(environment.ContentRootPath, "App_Data", "keys")));
        return services;
    }

    /// <summary>Uploaded documents: Azure Blob Storage when <c>Storage:Provider=AzureBlob</c>, otherwise local disk (<c>App_Data</c>).</summary>
    public static IServiceCollection AddDimsDocumentStorage(this IServiceCollection services, IConfiguration configuration)
    {
        if (UsesAzureBlob(configuration))
        {
            services.AddSingleton<IDocumentStorageService>(_ =>
            {
                var containerName = configuration["Storage:ContainerName"] ?? "documents";
                var client = new BlobServiceClient(new Uri(BlobServiceUri(configuration)), new DefaultAzureCredential());
                return new AzureBlobDocumentStorageService(client, containerName);
            });
        }
        else
        {
            services.AddSingleton<IDocumentStorageService, LocalDiskDocumentStorageService>();
        }
        return services;
    }

    /// <summary>Email is sent over SMTP in every environment, using the SMTP settings (Key Vault in Azure) read at send time.</summary>
    public static IServiceCollection AddDimsEmail(this IServiceCollection services)
    {
        services.AddSingleton<SmtpEmailSender>();
        services.AddScoped<IEmailSender, SettingsEmailSender>();
        return services;
    }
}
