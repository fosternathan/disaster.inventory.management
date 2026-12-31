using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dims.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class CaseDimensions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "HeightInches",
                table: "InventoryItems",
                type: "decimal(6,2)",
                precision: 6,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "LengthInches",
                table: "InventoryItems",
                type: "decimal(6,2)",
                precision: 6,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "WidthInches",
                table: "InventoryItems",
                type: "decimal(6,2)",
                precision: 6,
                scale: 2,
                nullable: true);

            // A case type with no size yet takes the size of its container, and every case already in inventory takes its type's.
            // EXEC keeps the new columns out of the batch that adds them, so an idempotent script still compiles.
            migrationBuilder.Sql("""
                EXEC(N'UPDATE t SET LengthInches = c.Length, WidthInches = c.Width, HeightInches = c.Depth
                FROM ItemTypes t JOIN Containers c ON c.Id = t.ContainerId
                WHERE t.IsCase = 1 AND t.LengthInches IS NULL AND c.Length > 0 AND c.Width > 0 AND c.Depth > 0;');
                EXEC(N'UPDATE i SET LengthInches = t.LengthInches, WidthInches = t.WidthInches, HeightInches = t.HeightInches
                FROM InventoryItems i JOIN ItemTypes t ON t.Id = i.ItemTypeId
                WHERE t.IsCase = 1 AND t.LengthInches IS NOT NULL;');
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "HeightInches",
                table: "InventoryItems");

            migrationBuilder.DropColumn(
                name: "LengthInches",
                table: "InventoryItems");

            migrationBuilder.DropColumn(
                name: "WidthInches",
                table: "InventoryItems");
        }
    }
}
