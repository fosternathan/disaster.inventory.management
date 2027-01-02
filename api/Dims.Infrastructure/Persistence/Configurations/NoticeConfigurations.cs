using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Dims.Infrastructure.Persistence.Configurations;

public sealed class OutboundEmailConfiguration : IEntityTypeConfiguration<OutboundEmail>
{
    public void Configure(EntityTypeBuilder<OutboundEmail> builder)
    {
        builder.Property(e => e.To).HasMaxLength(320);
        builder.Property(e => e.Subject).HasMaxLength(200);
        builder.HasIndex(e => e.SentAtUtc);
    }
}

public sealed class ItemConfirmationConfiguration : IEntityTypeConfiguration<ItemConfirmation>
{
    public void Configure(EntityTypeBuilder<ItemConfirmation> builder)
    {
        builder.Property(e => e.ResolvedBy).HasMaxLength(256);
        builder.HasOne(e => e.DisasterResponse).WithMany().HasForeignKey(e => e.DisasterResponseId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne(e => e.Item).WithMany().HasForeignKey(e => e.ItemId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(e => e.Location).WithMany().HasForeignKey(e => e.LocationId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(e => new { e.DisasterResponseId, e.ResolvedAtUtc });
    }
}

public class DrOutsidePlaceConfiguration : IEntityTypeConfiguration<DrOutsidePlace>
{
    public void Configure(EntityTypeBuilder<DrOutsidePlace> builder)
    {
        builder.HasIndex(p => new { p.DisasterResponseId, p.LocationId }).IsUnique();
        builder.HasOne(p => p.DisasterResponse).WithMany().HasForeignKey(p => p.DisasterResponseId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(p => p.Location).WithMany(l => l.AlsoOn).HasForeignKey(p => p.LocationId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class ImportMappingConfiguration : IEntityTypeConfiguration<ImportMapping>
{
    public void Configure(EntityTypeBuilder<ImportMapping> builder)
    {
        builder.Property(m => m.Description).HasMaxLength(200).IsRequired();
        builder.HasIndex(m => m.Description).IsUnique();
        builder.HasOne(m => m.ItemType).WithMany().HasForeignKey(m => m.ItemTypeId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class ItemNoteConfiguration : IEntityTypeConfiguration<ItemNote>
{
    public void Configure(EntityTypeBuilder<ItemNote> builder)
    {
        builder.Property(n => n.Text).HasMaxLength(1000).IsRequired();
        builder.Property(n => n.ResolvedBy).HasMaxLength(256);
        builder.Property(n => n.Resolution).HasMaxLength(500);
        builder.HasIndex(n => n.ItemId);
        builder.HasOne(n => n.Item).WithMany().HasForeignKey(n => n.ItemId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class CaseSealConfiguration : IEntityTypeConfiguration<CaseSeal>
{
    public void Configure(EntityTypeBuilder<CaseSeal> builder)
    {
        builder.Property(s => s.Number).HasMaxLength(40).IsRequired();
        builder.Property(s => s.SealedBy).HasMaxLength(256).IsRequired();
        builder.Property(s => s.BrokenBy).HasMaxLength(256).IsRequired();
        builder.HasIndex(s => s.CaseId);
        builder.HasOne(s => s.Case).WithMany().HasForeignKey(s => s.CaseId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class NotificationConfiguration : IEntityTypeConfiguration<Notification>
{
    public void Configure(EntityTypeBuilder<Notification> builder)
    {
        builder.Property(n => n.Title).HasMaxLength(200).IsRequired();
        builder.Property(n => n.Body).HasMaxLength(1000);
        builder.Property(n => n.Link).HasMaxLength(100);
        builder.Property(n => n.CreatedBy).HasMaxLength(256);
        builder.HasIndex(n => new { n.DisasterResponseId, n.Id });
    }
}

public sealed class NotificationReadConfiguration : IEntityTypeConfiguration<NotificationRead>
{
    public void Configure(EntityTypeBuilder<NotificationRead> builder)
    {
        builder.Property(n => n.UserName).HasMaxLength(256).IsRequired();
        builder.HasIndex(n => n.UserName).IsUnique();
    }
}
