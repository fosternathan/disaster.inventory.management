using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dims.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class DrToDrShipments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "FromDisasterResponseId",
                table: "Shipments",
                type: "int",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "FromDisasterResponseId",
                table: "Shipments");
        }
    }
}
