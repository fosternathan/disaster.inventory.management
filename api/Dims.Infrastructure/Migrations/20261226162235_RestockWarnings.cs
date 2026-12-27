using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dims.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class RestockWarnings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DashboardColor",
                table: "ItemTypes",
                type: "nvarchar(max)",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<int>(
                name: "RestockBelow",
                table: "ItemTypes",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "NoRestock",
                table: "DisasterResponses",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "RestockStopDays",
                table: "DisasterResponses",
                type: "int",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DashboardColor",
                table: "ItemTypes");

            migrationBuilder.DropColumn(
                name: "RestockBelow",
                table: "ItemTypes");

            migrationBuilder.DropColumn(
                name: "NoRestock",
                table: "DisasterResponses");

            migrationBuilder.DropColumn(
                name: "RestockStopDays",
                table: "DisasterResponses");
        }
    }
}
