using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dims.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class LodgingHotelId : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "LodgingHotelId",
                table: "Hotels",
                type: "int",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Hotels_DisasterResponseId_LodgingHotelId",
                table: "Hotels",
                columns: new[] { "DisasterResponseId", "LodgingHotelId" },
                unique: true,
                filter: "[LodgingHotelId] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Hotels_DisasterResponseId_LodgingHotelId",
                table: "Hotels");

            migrationBuilder.DropColumn(
                name: "LodgingHotelId",
                table: "Hotels");
        }
    }
}
