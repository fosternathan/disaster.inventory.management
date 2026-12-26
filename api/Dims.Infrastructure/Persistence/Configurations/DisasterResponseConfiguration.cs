using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Dims.Infrastructure.Persistence.Configurations;

public class DisasterResponseConfiguration : IEntityTypeConfiguration<DisasterResponse>
{
    public void Configure(EntityTypeBuilder<DisasterResponse> builder)
    {
        builder.ToTable("DisasterResponses");
        builder.HasKey(d => d.Id);
        builder.Property(d => d.RowVersion).IsRowVersion();

        builder.Property(d => d.DrNumber).HasMaxLength(20).IsRequired();
        builder.HasIndex(d => d.DrNumber).IsUnique();
        builder.Property(d => d.Name).HasMaxLength(255).IsRequired();
        builder.Property(d => d.Status).HasConversion<string>().HasMaxLength(20);

        builder.Property(d => d.MailingAddress).HasMaxLength(200);
        builder.Property(d => d.MailingCity).HasMaxLength(100);
        builder.Property(d => d.MailingState).HasMaxLength(2);
        builder.Property(d => d.MailingZip).HasMaxLength(10);
        builder.Property(d => d.LocationAddress).HasMaxLength(200);
        builder.Property(d => d.LocationAddress2).HasMaxLength(200);
        builder.Property(d => d.LocationCity).HasMaxLength(100);
        builder.Property(d => d.LocationState).HasMaxLength(2);
        builder.Property(d => d.LocationZip).HasMaxLength(10);
        builder.Property(d => d.IncomingFax).HasMaxLength(30);
        builder.Property(d => d.Email).HasMaxLength(256);
        builder.Property(d => d.ReportNotes).HasMaxLength(4000);
        builder.Property(d => d.SitRepEmails).HasMaxLength(1000);

        builder.Property(d => d.CreatedBy).HasMaxLength(256);
        builder.Property(d => d.ModifiedBy).HasMaxLength(256);

        builder.HasMany(d => d.Users)
            .WithOne(u => u.DisasterResponse)
            .HasForeignKey(u => u.DisasterResponseId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class DisasterResponseUserConfiguration : IEntityTypeConfiguration<DisasterResponseUser>
{
    public void Configure(EntityTypeBuilder<DisasterResponseUser> builder)
    {
        builder.ToTable("DisasterResponseUsers");
        builder.HasKey(u => u.Id);
        builder.Property(u => u.UserEmail).HasMaxLength(256).IsRequired();
        builder.Property(u => u.CanInventory).HasDefaultValue(true);
        builder.Property(u => u.CanShip).HasDefaultValue(true);
        builder.Property(u => u.CanReceive).HasDefaultValue(true);
        builder.Property(u => u.CanIssue).HasDefaultValue(true);
        builder.HasIndex(u => new { u.DisasterResponseId, u.UserEmail }).IsUnique();
    }
}
