using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Dims.Infrastructure.Persistence.Configurations;

public class SecurityLogEntryConfiguration : IEntityTypeConfiguration<SecurityLogEntry>
{
    public void Configure(EntityTypeBuilder<SecurityLogEntry> builder)
    {
        builder.ToTable("SecurityLog");
        builder.HasKey(s => s.Id);
        builder.Property(s => s.EventType).HasMaxLength(50).IsRequired();
        builder.Property(s => s.Outcome).HasMaxLength(20).IsRequired();
        builder.Property(s => s.SubjectEmail).HasMaxLength(320);
        builder.Property(s => s.Actor).HasMaxLength(320);
        builder.Property(s => s.IpAddress).HasMaxLength(45);
        builder.Property(s => s.Detail).HasMaxLength(1000);
        builder.HasIndex(s => s.OccurredAtUtc);
    }
}
