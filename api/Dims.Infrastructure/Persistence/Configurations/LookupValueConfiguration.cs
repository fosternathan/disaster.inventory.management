using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Dims.Infrastructure.Persistence.Configurations;

public class LookupValueConfiguration : IEntityTypeConfiguration<LookupValue>
{
    public void Configure(EntityTypeBuilder<LookupValue> builder)
    {
        builder.ToTable("LookupValues");
        builder.HasKey(l => l.Id);

        builder.Property(l => l.Category).HasConversion<string>().HasMaxLength(50).IsRequired();
        builder.Property(l => l.Code).HasMaxLength(100).IsRequired();
        builder.Property(l => l.Name).HasMaxLength(200).IsRequired();
        builder.HasIndex(l => new { l.Category, l.Code }).IsUnique();
        builder.Property(l => l.CreatedBy).HasMaxLength(256);
        builder.Property(l => l.ModifiedBy).HasMaxLength(256);
    }
}
