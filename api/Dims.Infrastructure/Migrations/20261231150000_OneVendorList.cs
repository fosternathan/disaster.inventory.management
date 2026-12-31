using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dims.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class OneVendorList : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "CanShipTo",
                table: "Vendors",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "ContactEmail",
                table: "Vendors",
                type: "nvarchar(320)",
                maxLength: 320,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "ContactName",
                table: "Vendors",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<int>(
                name: "LocationId",
                table: "Vendors",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Phone",
                table: "Vendors",
                type: "nvarchar(30)",
                maxLength: 30,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateIndex(
                name: "IX_Vendors_LocationId",
                table: "Vendors",
                column: "LocationId",
                unique: true,
                filter: "[LocationId] IS NOT NULL");

            migrationBuilder.AddForeignKey(
                name: "FK_Vendors_Locations_LocationId",
                table: "Vendors",
                column: "LocationId",
                principalTable: "Locations",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            // An external vendor is now for one DR only. Each DR that was sharing another DR's vendor gets its own copy, and its
            // equipment and past returns point at that copy, so no DR loses a vendor it was using.
            migrationBuilder.Sql("""
                SELECT s.DisasterResponseId, v.Id AS VendorId,
                    CASE WHEN EXISTS (SELECT 1 FROM Vendors o WHERE o.Code = v.Code AND (o.DisasterResponseId = s.DisasterResponseId OR o.DisasterResponseId IS NULL))
                            OR ROW_NUMBER() OVER (PARTITION BY s.DisasterResponseId, v.Code ORDER BY v.Id) > 1
                        THEN LEFT(v.Code, 19 - LEN(CAST(v.Id AS nvarchar(10)))) + N'-' + CAST(v.Id AS nvarchar(10))
                        ELSE v.Code END AS Code
                INTO #Shared
                FROM DrVendors s JOIN Vendors v ON v.Id = s.VendorId
                WHERE v.DisasterResponseId IS NOT NULL AND v.DisasterResponseId <> s.DisasterResponseId;

                INSERT INTO Vendors (DisasterResponseId, Code, CompanyName, AddressLine1, City, State, ZipCode, IsActive, CreatedAtUtc, CreatedBy, ModifiedAtUtc, ModifiedBy)
                SELECT s.DisasterResponseId, s.Code, v.CompanyName, v.AddressLine1, v.City, v.State, v.ZipCode, v.IsActive, v.CreatedAtUtc, v.CreatedBy, v.ModifiedAtUtc, v.ModifiedBy
                FROM #Shared s JOIN Vendors v ON v.Id = s.VendorId;

                UPDATE i SET i.VendorId = n.Id
                FROM InventoryItems i JOIN #Shared s ON s.VendorId = i.VendorId AND s.DisasterResponseId = i.DisasterResponseId
                    JOIN Vendors n ON n.DisasterResponseId = s.DisasterResponseId AND n.Code = s.Code;

                UPDATE r SET r.VendorId = n.Id
                FROM VendorReturns r JOIN #Shared s ON s.VendorId = r.VendorId AND s.DisasterResponseId = r.DisasterResponseId
                    JOIN Vendors n ON n.DisasterResponseId = s.DisasterResponseId AND n.Code = s.Code;

                DROP TABLE #Shared;
                """);

            migrationBuilder.DropTable(
                name: "DrVendors");

            // Every outside place becomes a vendor equipment can be sent to, keeping its location so shipments and what was sent there
            // still point at it. One listed on a single DR, and never used by another, is that DR's external vendor; the rest are internal.
            // National storage spots that were never listed or sent to are not vendors and stay on Locations.
            migrationBuilder.Sql("""
                SELECT l.Id AS LocationId,
                    CASE WHEN (SELECT COUNT(*) FROM DrOutsidePlaces p WHERE p.LocationId = l.Id) = 1
                            AND NOT EXISTS (SELECT 1 FROM InventoryItems i WHERE i.LocationId = l.Id AND i.DisasterResponseId <> (SELECT MIN(p.DisasterResponseId) FROM DrOutsidePlaces p WHERE p.LocationId = l.Id))
                            AND NOT EXISTS (SELECT 1 FROM Shipments s WHERE s.ToLocationId = l.Id AND s.DisasterResponseId <> (SELECT MIN(p.DisasterResponseId) FROM DrOutsidePlaces p WHERE p.LocationId = l.Id))
                        THEN (SELECT MIN(p.DisasterResponseId) FROM DrOutsidePlaces p WHERE p.LocationId = l.Id) END AS DrId,
                    CAST(NULL AS int) AS VendorId
                INTO #Places
                FROM Locations l
                WHERE l.DisasterResponseId IS NULL AND l.IsLogisticsCenter = 0
                    AND ((l.IsSite = 1 AND l.ParentLocationId IS NULL)
                        OR EXISTS (SELECT 1 FROM DrOutsidePlaces p WHERE p.LocationId = l.Id)
                        OR EXISTS (SELECT 1 FROM InventoryItems i WHERE i.LocationId = l.Id AND i.Status = 'ReturnedToVendor')
                        OR EXISTS (SELECT 1 FROM Shipments s WHERE s.ToLocationId = l.Id));

                -- Already in the vendor list under the same code and name, with no other address: the same vendor, so it is joined, not repeated.
                UPDATE p SET p.VendorId = m.VendorId
                FROM #Places p JOIN (
                    SELECT p.LocationId, v.Id AS VendorId,
                        ROW_NUMBER() OVER (PARTITION BY p.LocationId ORDER BY v.DisasterResponseId, v.Id) AS PlacePick,
                        ROW_NUMBER() OVER (PARTITION BY v.Id ORDER BY p.LocationId) AS VendorPick
                    FROM #Places p JOIN Locations l ON l.Id = p.LocationId
                        JOIN Vendors v ON v.Code = l.Code AND v.CompanyName = l.Name AND (v.DisasterResponseId IS NULL OR v.DisasterResponseId = p.DrId)
                            AND ((v.AddressLine1 = N'' AND v.City = N'' AND v.ZipCode = N'') OR (v.AddressLine1 = l.AddressLine1 AND v.City = l.City AND v.ZipCode = l.ZipCode))
                ) m ON m.LocationId = p.LocationId AND m.PlacePick = 1 AND m.VendorPick = 1;

                UPDATE v SET v.LocationId = l.Id, v.CanShipTo = CASE WHEN l.DateClosed IS NULL THEN 1 ELSE 0 END, v.AddressLine1 = l.AddressLine1, v.City = l.City,
                    v.State = l.State, v.ZipCode = l.ZipCode, v.ContactName = l.ContactName, v.Phone = l.Phone, v.ContactEmail = l.ContactEmail
                FROM Vendors v JOIN #Places p ON p.VendorId = v.Id JOIN Locations l ON l.Id = p.LocationId;

                INSERT INTO Vendors (DisasterResponseId, Code, CompanyName, AddressLine1, City, State, ZipCode, ContactName, Phone, ContactEmail, IsActive, CanShipTo, LocationId,
                    CreatedAtUtc, CreatedBy, ModifiedAtUtc, ModifiedBy)
                SELECT p.DrId,
                    CASE WHEN EXISTS (SELECT 1 FROM Vendors o WHERE o.Code = l.Code AND (p.DrId IS NULL OR o.DisasterResponseId IS NULL OR o.DisasterResponseId = p.DrId))
                            OR ROW_NUMBER() OVER (PARTITION BY l.Code ORDER BY l.Id) > 1
                        THEN l.Code + N'-' + CAST(l.Id AS nvarchar(10)) ELSE l.Code END,
                    l.Name, l.AddressLine1, l.City, l.State, l.ZipCode, l.ContactName, l.Phone, l.ContactEmail,
                    CASE WHEN l.DateClosed IS NULL THEN 1 ELSE 0 END, CASE WHEN l.DateClosed IS NULL THEN 1 ELSE 0 END, l.Id,
                    l.CreatedAtUtc, l.CreatedBy, l.ModifiedAtUtc, l.ModifiedBy
                FROM #Places p JOIN Locations l ON l.Id = p.LocationId
                WHERE p.VendorId IS NULL;

                DROP TABLE #Places;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Vendors_Locations_LocationId",
                table: "Vendors");

            migrationBuilder.DropIndex(
                name: "IX_Vendors_LocationId",
                table: "Vendors");

            migrationBuilder.DropColumn(
                name: "CanShipTo",
                table: "Vendors");

            migrationBuilder.DropColumn(
                name: "ContactEmail",
                table: "Vendors");

            migrationBuilder.DropColumn(
                name: "ContactName",
                table: "Vendors");

            migrationBuilder.DropColumn(
                name: "LocationId",
                table: "Vendors");

            migrationBuilder.DropColumn(
                name: "Phone",
                table: "Vendors");

            migrationBuilder.CreateTable(
                name: "DrVendors",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    DisasterResponseId = table.Column<int>(type: "int", nullable: false),
                    VendorId = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    ModifiedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ModifiedBy = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DrVendors", x => x.Id);
                    table.ForeignKey(
                        name: "FK_DrVendors_DisasterResponses_DisasterResponseId",
                        column: x => x.DisasterResponseId,
                        principalTable: "DisasterResponses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_DrVendors_Vendors_VendorId",
                        column: x => x.VendorId,
                        principalTable: "Vendors",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_DrVendors_DisasterResponseId_VendorId",
                table: "DrVendors",
                columns: new[] { "DisasterResponseId", "VendorId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_DrVendors_VendorId",
                table: "DrVendors",
                column: "VendorId");
        }
    }
}
