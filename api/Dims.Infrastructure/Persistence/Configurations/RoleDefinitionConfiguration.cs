using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Dims.Infrastructure.Persistence.Configurations;

public class RoleDefinitionConfiguration : IEntityTypeConfiguration<RoleDefinition>
{
    public void Configure(EntityTypeBuilder<RoleDefinition> builder)
    {
        builder.ToTable("RoleDefinitions");
        builder.HasKey(r => r.Id);
        builder.Property(r => r.Name).HasMaxLength(50).IsRequired();
        builder.HasIndex(r => r.Name).IsUnique();
        builder.Property(r => r.WorksLike).HasConversion<string>().HasMaxLength(20).IsRequired();
        builder.Property(r => r.Description).HasMaxLength(500).IsRequired();
        builder.Property(r => r.CreatedBy).HasMaxLength(256);
        builder.Property(r => r.ModifiedBy).HasMaxLength(256);
        builder.HasMany(r => r.ScreenAccess).WithOne(a => a.RoleDefinition).HasForeignKey(a => a.RoleDefinitionId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class RoleScreenAccessConfiguration : IEntityTypeConfiguration<RoleScreenAccess>
{
    public void Configure(EntityTypeBuilder<RoleScreenAccess> builder)
    {
        builder.ToTable("RoleScreenAccess");
        builder.HasKey(a => a.Id);
        builder.Property(a => a.ScreenKey).HasMaxLength(50).IsRequired();
        builder.Property(a => a.Access).HasMaxLength(30).IsRequired();
        builder.HasIndex(a => new { a.RoleDefinitionId, a.ScreenKey }).IsUnique();
        builder.Property(a => a.CreatedBy).HasMaxLength(256);
        builder.Property(a => a.ModifiedBy).HasMaxLength(256);
    }
}
