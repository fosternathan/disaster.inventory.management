using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dims.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class RoleWarehouseAccess : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "WarehouseAccess",
                table: "RoleDefinitions",
                type: "bit",
                nullable: false,
                defaultValue: false);

            // Roles already in the database keep working: Logistics starts with it on (an Administrator always has it).
            migrationBuilder.Sql("UPDATE RoleDefinitions SET WarehouseAccess = 1 WHERE Name IN ('Admin', 'Logistics');");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "WarehouseAccess",
                table: "RoleDefinitions");
        }
    }
}
