using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dims.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class IssueAndReturn : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_IssueRecords_DisasterResponseId",
                table: "IssueRecords");

            migrationBuilder.AddColumn<string>(
                name: "MemberNumber",
                table: "Staff",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<bool>(
                name: "Orphanable",
                table: "ItemTypes",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AlterColumn<int>(
                name: "StaffId",
                table: "IssueRecords",
                type: "int",
                nullable: true,
                oldClrType: typeof(int),
                oldType: "int");

            migrationBuilder.AddColumn<Guid>(
                name: "ClientRequestId",
                table: "IssueRecords",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Comments",
                table: "IssueRecords",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateIndex(
                name: "IX_IssueRecords_DisasterResponseId_ClientRequestId",
                table: "IssueRecords",
                columns: new[] { "DisasterResponseId", "ClientRequestId" });

            // Item types already in the database get the legacy `Type.Orphanable` values (new ones are seeded with them).
            migrationBuilder.Sql("""
                UPDATE ItemTypes SET Orphanable = 1 WHERE Name IN (
                    'CELL-1ST', 'CELL-A', 'CELL-AS', 'CELL-O', 'CELL-S', 'CELL-T', 'CELL-V', 'CELL-VS',
                    'GPS', 'HS-A', 'HS-IRI', 'HS-O', 'HS-S', 'HS-V',
                    'LT', 'LT-E5400', 'LT-E5470', 'LT-E5480', 'LT-E8400', 'LT-T450',
                    'TBLT-LMX', 'TBLT-MS', 'TRACKER')
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_IssueRecords_DisasterResponseId_ClientRequestId",
                table: "IssueRecords");

            migrationBuilder.DropColumn(
                name: "MemberNumber",
                table: "Staff");

            migrationBuilder.DropColumn(
                name: "Orphanable",
                table: "ItemTypes");

            migrationBuilder.DropColumn(
                name: "ClientRequestId",
                table: "IssueRecords");

            migrationBuilder.DropColumn(
                name: "Comments",
                table: "IssueRecords");

            migrationBuilder.AlterColumn<int>(
                name: "StaffId",
                table: "IssueRecords",
                type: "int",
                nullable: false,
                defaultValue: 0,
                oldClrType: typeof(int),
                oldType: "int",
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_IssueRecords_DisasterResponseId",
                table: "IssueRecords",
                column: "DisasterResponseId");
        }
    }
}
