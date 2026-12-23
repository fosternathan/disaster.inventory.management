using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Dims.Infrastructure.Persistence.Configurations;

public class AuditLogEntryConfiguration : IEntityTypeConfiguration<AuditLogEntry>
{
    public void Configure(EntityTypeBuilder<AuditLogEntry> builder)
    {
        builder.ToTable("AuditLog");
        builder.HasKey(a => a.Id);

        builder.Property(a => a.EntityName).HasMaxLength(100).IsRequired();
        builder.Property(a => a.FieldName).HasMaxLength(100).IsRequired();
        builder.Property(a => a.ChangeType).HasMaxLength(20).IsRequired();
        builder.Property(a => a.ChangedBy).HasMaxLength(256).IsRequired();
        builder.Property(a => a.OldValue).HasColumnType("nvarchar(max)");
        builder.Property(a => a.NewValue).HasColumnType("nvarchar(max)");

        builder.HasIndex(a => new { a.EntityName, a.EntityId });
    }
}
