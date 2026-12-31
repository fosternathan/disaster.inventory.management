using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dims.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class SitRepParts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "FiguresJson",
                table: "SitReps",
                type: "nvarchar(max)",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "InventoryNeeds",
                table: "SitReps",
                type: "nvarchar(4000)",
                maxLength: 4000,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Planned",
                table: "SitReps",
                type: "nvarchar(4000)",
                maxLength: 4000,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Problems",
                table: "SitReps",
                type: "nvarchar(4000)",
                maxLength: 4000,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "StaffNotes",
                table: "SitReps",
                type: "nvarchar(4000)",
                maxLength: 4000,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "StaffingNeeds",
                table: "SitReps",
                type: "nvarchar(4000)",
                maxLength: 4000,
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "FiguresJson",
                table: "SitReps");

            migrationBuilder.DropColumn(
                name: "InventoryNeeds",
                table: "SitReps");

            migrationBuilder.DropColumn(
                name: "Planned",
                table: "SitReps");

            migrationBuilder.DropColumn(
                name: "Problems",
                table: "SitReps");

            migrationBuilder.DropColumn(
                name: "StaffNotes",
                table: "SitReps");

            migrationBuilder.DropColumn(
                name: "StaffingNeeds",
                table: "SitReps");
        }
    }
}
