using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Dims.Infrastructure.Persistence.Configurations;

public class AppUserConfiguration : IEntityTypeConfiguration<AppUser>
{
    public void Configure(EntityTypeBuilder<AppUser> builder)
    {
        builder.ToTable("AppUsers");
        builder.HasKey(u => u.Id);
        builder.Property(u => u.Email).HasMaxLength(320).IsRequired();
        builder.HasIndex(u => u.Email).IsUnique();
        builder.Property(u => u.DisplayName).HasMaxLength(200).IsRequired();
        // Stored by name so the table reads "Admin" rather than a number, and a new role is a code change, not a data change.
        builder.Property(u => u.Role).HasConversion<string>().HasMaxLength(20).IsRequired();
        builder.Property(u => u.SignInMethod).HasConversion<string>().HasMaxLength(10).IsRequired();
        builder.Property(u => u.CreatedBy).HasMaxLength(256);
        builder.Property(u => u.ModifiedBy).HasMaxLength(256);
        builder.Ignore(u => u.RoleName);
        // A role someone holds cannot be deleted.
        builder.HasOne(u => u.AddedRole).WithMany().HasForeignKey(u => u.AddedRoleId).OnDelete(DeleteBehavior.Restrict);
        builder.HasMany(u => u.Sessions).WithOne(s => s.AppUser).HasForeignKey(s => s.AppUserId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class UserSessionConfiguration : IEntityTypeConfiguration<UserSession>
{
    public void Configure(EntityTypeBuilder<UserSession> builder)
    {
        builder.ToTable("UserSessions");
        builder.HasKey(s => s.Id);
        builder.Property(s => s.TokenHash).HasMaxLength(64).IsRequired();
        builder.HasIndex(s => s.TokenHash).IsUnique();
    }
}

public class EmailSignInCodeConfiguration : IEntityTypeConfiguration<EmailSignInCode>
{
    public void Configure(EntityTypeBuilder<EmailSignInCode> builder)
    {
        builder.ToTable("EmailSignInCodes");
        builder.HasKey(c => c.Id);
        builder.Property(c => c.Email).HasMaxLength(320).IsRequired();
        builder.HasIndex(c => c.Email);
        builder.Property(c => c.CodeSalt).HasMaxLength(64).IsRequired();
        builder.Property(c => c.CodeHash).HasMaxLength(64).IsRequired();
    }
}
