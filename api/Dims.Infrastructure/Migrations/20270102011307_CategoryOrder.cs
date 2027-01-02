using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dims.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class CategoryOrder : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "SortOrder",
                table: "ItemGroups",
                type: "int",
                nullable: false,
                defaultValue: 0);

            // Categories were listed by name until now, so they start in that order.
            migrationBuilder.Sql(@"
                WITH Ordered AS (SELECT SortOrder, ROW_NUMBER() OVER (ORDER BY Name) * 10 AS Position FROM ItemGroups)
                UPDATE Ordered SET SortOrder = Position;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SortOrder",
                table: "ItemGroups");
        }
    }
}
