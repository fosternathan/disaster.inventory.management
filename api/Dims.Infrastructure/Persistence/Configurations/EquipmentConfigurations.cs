using Dims.Domain.Common;
using Dims.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Dims.Infrastructure.Persistence.Configurations;

// Delete rules: a Disaster Response, location, vendor or item is never deleted out from under data that refers to it (Restrict), so the
// API refuses with a message instead. Only a record's own children go with it (a shipment's cases, a count's lines).

internal static class ConfigurationExtensions
{
    public static void Audited<T>(this EntityTypeBuilder<T> b) where T : AuditableEntity
    {
        b.HasKey(e => e.Id);
        b.Property(e => e.CreatedBy).HasMaxLength(256);
        b.Property(e => e.ModifiedBy).HasMaxLength(256);
    }
}

public class ItemGroupConfiguration : IEntityTypeConfiguration<ItemGroup>
{
    public void Configure(EntityTypeBuilder<ItemGroup> b)
    {
        b.ToTable("ItemGroups"); b.Audited();
        b.Property(e => e.Name).HasMaxLength(100).IsRequired();
        b.Property(e => e.Description).HasMaxLength(200);
        b.HasIndex(e => e.Name).IsUnique();
    }
}

public class ItemGroupStockLevelConfiguration : IEntityTypeConfiguration<ItemGroupStockLevel>
{
    public void Configure(EntityTypeBuilder<ItemGroupStockLevel> b)
    {
        b.ToTable("ItemGroupStockLevels");
        b.HasKey(e => e.Id);
        b.Property(e => e.Color).HasMaxLength(7).IsRequired();
        b.HasIndex(e => new { e.ItemGroupId, e.Below }).IsUnique();
        b.HasOne(e => e.ItemGroup).WithMany(g => g.StockLevels).HasForeignKey(e => e.ItemGroupId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class ContainerConfiguration : IEntityTypeConfiguration<Container>
{
    public void Configure(EntityTypeBuilder<Container> b)
    {
        b.ToTable("Containers"); b.Audited();
        b.Property(e => e.Name).HasMaxLength(100).IsRequired();
        b.HasIndex(e => e.Name).IsUnique();
    }
}

public class ItemTypeConfiguration : IEntityTypeConfiguration<ItemType>
{
    public void Configure(EntityTypeBuilder<ItemType> b)
    {
        b.ToTable("ItemTypes"); b.Audited();
        b.Property(e => e.Name).HasMaxLength(100).IsRequired();
        b.Property(e => e.Description).HasMaxLength(200);
        b.Property(e => e.Prefix).HasMaxLength(20);
        b.Property(e => e.DefaultAccessories).HasMaxLength(500);
        b.Property(e => e.LengthInches).HasPrecision(6, 2);
        b.Property(e => e.WidthInches).HasPrecision(6, 2);
        b.Property(e => e.HeightInches).HasPrecision(6, 2);
        b.HasIndex(e => e.Name).IsUnique();
        b.HasOne(e => e.ItemGroup).WithMany().HasForeignKey(e => e.ItemGroupId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(e => e.Container).WithMany().HasForeignKey(e => e.ContainerId).OnDelete(DeleteBehavior.Restrict);
        b.HasMany(e => e.ValidCases).WithOne(v => v.ItemType).HasForeignKey(v => v.ItemTypeId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class ItemTypeValidCaseConfiguration : IEntityTypeConfiguration<ItemTypeValidCase>
{
    public void Configure(EntityTypeBuilder<ItemTypeValidCase> b)
    {
        b.ToTable("ItemTypeValidCases"); b.HasKey(e => e.Id);
        b.HasIndex(e => new { e.ItemTypeId, e.CaseItemTypeId }).IsUnique();
        b.HasOne(e => e.CaseItemType).WithMany().HasForeignKey(e => e.CaseItemTypeId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class LocationConfiguration : IEntityTypeConfiguration<Location>
{
    public void Configure(EntityTypeBuilder<Location> b)
    {
        b.ToTable("Locations"); b.Audited();
        b.Property(e => e.Code).HasMaxLength(8).IsRequired();
        b.Property(e => e.Name).HasMaxLength(200).IsRequired();
        b.Property(e => e.AddressLine1).HasMaxLength(255);
        b.Property(e => e.AddressLine2).HasMaxLength(255);
        b.Property(e => e.City).HasMaxLength(100);
        b.Property(e => e.State).HasMaxLength(2);
        b.Property(e => e.ZipCode).HasMaxLength(10);
        b.Property(e => e.Notes).HasMaxLength(2000);
        // A location code is unique within its Disaster Response (the national center has none, so SQL Server treats its null as one value).
        b.HasIndex(e => new { e.DisasterResponseId, e.Code }).IsUnique();
        b.Property(e => e.ContactName).HasMaxLength(100);
        b.Property(e => e.Phone).HasMaxLength(30);
        b.HasOne(e => e.DisasterResponse).WithMany().HasForeignKey(e => e.DisasterResponseId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(e => e.ParentLocation).WithMany().HasForeignKey(e => e.ParentLocationId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class VendorConfiguration : IEntityTypeConfiguration<Vendor>
{
    public void Configure(EntityTypeBuilder<Vendor> b)
    {
        b.ToTable("Vendors"); b.Audited();
        b.Property(e => e.ContactName).HasMaxLength(100);
        b.Property(e => e.Phone).HasMaxLength(30);
        b.Property(e => e.ContactEmail).HasMaxLength(320);
        b.HasIndex(e => e.LocationId).IsUnique();
        b.HasOne(e => e.Location).WithMany().HasForeignKey(e => e.LocationId).OnDelete(DeleteBehavior.Restrict);
        b.Property(e => e.Code).HasMaxLength(20).IsRequired();
        b.Property(e => e.CompanyName).HasMaxLength(200).IsRequired();
        b.Property(e => e.AddressLine1).HasMaxLength(255);
        b.Property(e => e.City).HasMaxLength(100);
        b.Property(e => e.State).HasMaxLength(2);
        b.Property(e => e.ZipCode).HasMaxLength(10);
        b.HasIndex(e => new { e.DisasterResponseId, e.Code }).IsUnique();
        b.HasOne(e => e.DisasterResponse).WithMany().HasForeignKey(e => e.DisasterResponseId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class StaffConfiguration : IEntityTypeConfiguration<Staff>
{
    public void Configure(EntityTypeBuilder<Staff> b)
    {
        b.ToTable("Staff"); b.Audited();
        b.Property(e => e.FirstName).HasMaxLength(100).IsRequired();
        b.Property(e => e.LastName).HasMaxLength(100).IsRequired();
        b.Property(e => e.MemberNumber).HasMaxLength(20);
        b.Property(e => e.Email).HasMaxLength(256);
        b.Property(e => e.Phone).HasMaxLength(30);
        b.Property(e => e.PositionCode).HasMaxLength(50);
        b.Property(e => e.PersonnelClassCode).HasMaxLength(50);
        b.Property(e => e.ActivityCode).HasMaxLength(50);
        b.Property(e => e.StaffingCategoryCode).HasMaxLength(50);
        b.Property(e => e.FunctionalGroupCode).HasMaxLength(50);
        b.HasOne(e => e.DisasterResponse).WithMany().HasForeignKey(e => e.DisasterResponseId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class InventoryItemConfiguration : IEntityTypeConfiguration<InventoryItem>
{
    public void Configure(EntityTypeBuilder<InventoryItem> b)
    {
        b.ToTable("InventoryItems"); b.Audited();
        b.Property(e => e.LengthInches).HasPrecision(6, 2);
        b.Property(e => e.WidthInches).HasPrecision(6, 2);
        b.Property(e => e.HeightInches).HasPrecision(6, 2);
        b.Property(e => e.MaintenanceNote).HasMaxLength(500);
        b.Property(e => e.SealNumber).HasMaxLength(40).IsRequired();
        b.Ignore(e => e.NewSeal);
        b.Property(e => e.RowVersion).IsRowVersion();
        b.Property(e => e.ItemNumber).HasMaxLength(50).IsRequired();
        b.Property(e => e.AssetNumber).HasMaxLength(50);
        b.Property(e => e.SerialNumber).HasMaxLength(200);
        b.Property(e => e.Description).HasMaxLength(100).IsRequired();
        b.Property(e => e.Manufacturer).HasMaxLength(200);
        b.Property(e => e.ModelNumber).HasMaxLength(100);
        b.Property(e => e.ReceivedVia).HasMaxLength(100);
        b.Property(e => e.Accessories).HasMaxLength(500);
        b.Property(e => e.Status).HasConversion<string>().HasMaxLength(20);
        b.Property(e => e.PurchasePrice).HasPrecision(12, 2);
        b.HasIndex(e => new { e.DisasterResponseId, e.ItemNumber }).IsUnique();
        b.HasIndex(e => new { e.DisasterResponseId, e.SerialNumber });
        b.HasIndex(e => new { e.DisasterResponseId, e.Status });
        b.HasOne(e => e.DisasterResponse).WithMany().HasForeignKey(e => e.DisasterResponseId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(e => e.ItemType).WithMany().HasForeignKey(e => e.ItemTypeId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(e => e.ParentCase).WithMany().HasForeignKey(e => e.ParentCaseId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(e => e.Location).WithMany().HasForeignKey(e => e.LocationId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(e => e.Vendor).WithMany().HasForeignKey(e => e.VendorId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class ShipmentConfiguration : IEntityTypeConfiguration<Shipment>
{
    public void Configure(EntityTypeBuilder<Shipment> b)
    {
        b.ToTable("Shipments"); b.Audited();
        b.Property(e => e.ImportFileName).HasMaxLength(260);
        b.HasOne(e => e.DisasterResponse).WithMany().HasForeignKey(e => e.DisasterResponseId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(e => e.FromLocation).WithMany().HasForeignKey(e => e.FromLocationId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(e => e.ToLocation).WithMany().HasForeignKey(e => e.ToLocationId).OnDelete(DeleteBehavior.Restrict);
        b.HasMany(e => e.Cases).WithOne(c => c.Shipment).HasForeignKey(c => c.ShipmentId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class ShipmentCaseConfiguration : IEntityTypeConfiguration<ShipmentCase>
{
    public void Configure(EntityTypeBuilder<ShipmentCase> b)
    {
        b.ToTable("ShipmentCases"); b.Audited();
        b.Property(e => e.TrackingNumber).HasMaxLength(60);
        b.Property(e => e.CarrierCode).HasMaxLength(50);
        b.Property(e => e.ReceivingNote).HasMaxLength(500);
        b.HasIndex(e => e.TrackingNumber);
        b.HasOne(e => e.CaseItem).WithMany().HasForeignKey(e => e.CaseItemId).OnDelete(DeleteBehavior.Restrict);
        b.HasMany(e => e.Items).WithOne(i => i.ShipmentCase).HasForeignKey(i => i.ShipmentCaseId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class ShipmentCaseItemConfiguration : IEntityTypeConfiguration<ShipmentCaseItem>
{
    public void Configure(EntityTypeBuilder<ShipmentCaseItem> b)
    {
        b.ToTable("ShipmentCaseItems"); b.Audited();
        b.HasOne(e => e.Item).WithMany().HasForeignKey(e => e.ItemId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class IssueRecordConfiguration : IEntityTypeConfiguration<IssueRecord>
{
    public void Configure(EntityTypeBuilder<IssueRecord> b)
    {
        b.ToTable("IssueRecords"); b.Audited();
        b.Property(e => e.ActivityCode).HasMaxLength(50);
        b.Property(e => e.FunctionalGroupCode).HasMaxLength(50);
        b.Property(e => e.PositionCode).HasMaxLength(50);
        b.Property(e => e.IssuedBy).HasMaxLength(256);
        b.Property(e => e.ReturnedBy).HasMaxLength(256);
        b.Property(e => e.Accessories).HasMaxLength(500);
        b.Property(e => e.Comments).HasMaxLength(500);
        b.HasIndex(e => new { e.DisasterResponseId, e.ClientRequestId });
        b.HasIndex(e => new { e.ItemId, e.ReturnedAtUtc });
        b.HasOne(e => e.DisasterResponse).WithMany().HasForeignKey(e => e.DisasterResponseId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(e => e.Item).WithMany().HasForeignKey(e => e.ItemId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(e => e.Staff).WithMany().HasForeignKey(e => e.StaffId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(e => e.Location).WithMany().HasForeignKey(e => e.LocationId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class VendorReturnConfiguration : IEntityTypeConfiguration<VendorReturn>
{
    public void Configure(EntityTypeBuilder<VendorReturn> b)
    {
        b.ToTable("VendorReturns"); b.Audited();
        b.Property(e => e.MethodCode).HasMaxLength(50);
        b.Property(e => e.TrackingNumber).HasMaxLength(60);
        b.Property(e => e.Reason).HasMaxLength(500);
        b.HasOne(e => e.DisasterResponse).WithMany().HasForeignKey(e => e.DisasterResponseId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(e => e.Item).WithMany().HasForeignKey(e => e.ItemId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(e => e.Vendor).WithMany().HasForeignKey(e => e.VendorId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class CountSessionConfiguration : IEntityTypeConfiguration<CountSession>
{
    public void Configure(EntityTypeBuilder<CountSession> b)
    {
        b.ToTable("CountSessions"); b.Audited();
        b.Property(e => e.Name).HasMaxLength(200).IsRequired();
        b.HasOne(e => e.DisasterResponse).WithMany().HasForeignKey(e => e.DisasterResponseId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(e => e.Location).WithMany().HasForeignKey(e => e.LocationId).OnDelete(DeleteBehavior.Restrict);
        b.HasMany(e => e.Lines).WithOne(l => l.CountSession).HasForeignKey(l => l.CountSessionId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class CountLineConfiguration : IEntityTypeConfiguration<CountLine>
{
    public void Configure(EntityTypeBuilder<CountLine> b)
    {
        b.ToTable("CountLines"); b.Audited();
        b.Property(e => e.ScannedNumber).HasMaxLength(100);
        b.Property(e => e.Outcome).HasConversion<string>().HasMaxLength(20);
        b.HasOne(e => e.Item).WithMany().HasForeignKey(e => e.ItemId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class HotelConfiguration : IEntityTypeConfiguration<Hotel>
{
    public void Configure(EntityTypeBuilder<Hotel> b)
    {
        b.ToTable("Hotels"); b.Audited();
        // One copy of a Lodging hotel on each DR, even when two people pick it at once.
        b.HasIndex(e => new { e.DisasterResponseId, e.LodgingHotelId }).IsUnique().HasFilter("[LodgingHotelId] IS NOT NULL");
        b.HasIndex(e => e.DisasterResponseId);
        b.Property(e => e.Name).HasMaxLength(200).IsRequired();
        b.Property(e => e.AddressLine1).HasMaxLength(255);
        b.Property(e => e.City).HasMaxLength(100);
        b.Property(e => e.State).HasMaxLength(2);
        b.Property(e => e.Phone).HasMaxLength(30);
        b.HasOne(e => e.DisasterResponse).WithMany().HasForeignKey(e => e.DisasterResponseId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class VehicleConfiguration : IEntityTypeConfiguration<Vehicle>
{
    public void Configure(EntityTypeBuilder<Vehicle> b)
    {
        b.ToTable("Vehicles"); b.Audited();
        b.Property(e => e.Make).HasMaxLength(100);
        b.Property(e => e.Model).HasMaxLength(100);
        b.Property(e => e.ColorCode).HasMaxLength(50);
        b.Property(e => e.PlateNumber).HasMaxLength(20);
        b.Property(e => e.PlateState).HasMaxLength(2);
        b.Property(e => e.KeyNumber).HasMaxLength(20);
        b.Property(e => e.RentalLocation).HasMaxLength(200);
        b.HasOne(e => e.DisasterResponse).WithMany().HasForeignKey(e => e.DisasterResponseId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class SitRepConfiguration : IEntityTypeConfiguration<SitRep>
{
    public void Configure(EntityTypeBuilder<SitRep> b)
    {
        b.ToTable("SitReps"); b.Audited();
        b.Property(e => e.Summary).HasMaxLength(4000);
        b.Property(e => e.Planned).HasMaxLength(4000);
        b.Property(e => e.Problems).HasMaxLength(4000);
        b.Property(e => e.StaffNotes).HasMaxLength(4000);
        b.Property(e => e.StaffingNeeds).HasMaxLength(4000);
        b.Property(e => e.InventoryNeeds).HasMaxLength(4000);
        b.HasIndex(e => new { e.DisasterResponseId, e.ReportDate }).IsUnique();
        b.HasOne(e => e.DisasterResponse).WithMany().HasForeignKey(e => e.DisasterResponseId).OnDelete(DeleteBehavior.Restrict);
    }
}
