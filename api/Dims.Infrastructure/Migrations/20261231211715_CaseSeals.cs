using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dims.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class CaseSeals : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "SealNumber",
                table: "InventoryItems",
                type: "nvarchar(40)",
                maxLength: 40,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateTable(
                name: "CaseSeals",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    CaseId = table.Column<int>(type: "int", nullable: false),
                    Number = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    SealedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    SealedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    BrokenAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    BrokenBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CaseSeals", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CaseSeals_InventoryItems_CaseId",
                        column: x => x.CaseId,
                        principalTable: "InventoryItems",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CaseSeals_CaseId",
                table: "CaseSeals",
                column: "CaseId");

            // A case that is sealed now has a seal nobody recorded: it starts the history without a number, a date or a name.
            migrationBuilder.Sql("""
                INSERT INTO CaseSeals (CaseId, Number, SealedBy, BrokenBy)
                SELECT Id, N'', N'', N'' FROM InventoryItems WHERE IsSealed = 1;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CaseSeals");

            migrationBuilder.DropColumn(
                name: "SealNumber",
                table: "InventoryItems");
        }
    }
}
