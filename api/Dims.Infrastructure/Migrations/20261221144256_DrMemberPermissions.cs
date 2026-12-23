using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dims.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class DrMemberPermissions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "CanInventory",
                table: "DisasterResponseUsers",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<bool>(
                name: "CanIssue",
                table: "DisasterResponseUsers",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<bool>(
                name: "CanReceive",
                table: "DisasterResponseUsers",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<bool>(
                name: "CanShip",
                table: "DisasterResponseUsers",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsLead",
                table: "DisasterResponseUsers",
                type: "bit",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CanInventory",
                table: "DisasterResponseUsers");

            migrationBuilder.DropColumn(
                name: "CanIssue",
                table: "DisasterResponseUsers");

            migrationBuilder.DropColumn(
                name: "CanReceive",
                table: "DisasterResponseUsers");

            migrationBuilder.DropColumn(
                name: "CanShip",
                table: "DisasterResponseUsers");

            migrationBuilder.DropColumn(
                name: "IsLead",
                table: "DisasterResponseUsers");
        }
    }
}
