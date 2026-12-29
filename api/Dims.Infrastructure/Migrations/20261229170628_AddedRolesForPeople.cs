using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dims.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddedRolesForPeople : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "WorksLike",
                table: "RoleDefinitions",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "Viewer");

            // Roles added before now had nobody in them, so they start from the least. A built-in role works like itself.
            migrationBuilder.Sql("UPDATE RoleDefinitions SET WorksLike = Name WHERE IsBuiltIn = 1;");

            migrationBuilder.AddColumn<int>(
                name: "AddedRoleId",
                table: "AppUsers",
                type: "int",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_AppUsers_AddedRoleId",
                table: "AppUsers",
                column: "AddedRoleId");

            migrationBuilder.AddForeignKey(
                name: "FK_AppUsers_RoleDefinitions_AddedRoleId",
                table: "AppUsers",
                column: "AddedRoleId",
                principalTable: "RoleDefinitions",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_AppUsers_RoleDefinitions_AddedRoleId",
                table: "AppUsers");

            migrationBuilder.DropIndex(
                name: "IX_AppUsers_AddedRoleId",
                table: "AppUsers");

            migrationBuilder.DropColumn(
                name: "WorksLike",
                table: "RoleDefinitions");

            migrationBuilder.DropColumn(
                name: "AddedRoleId",
                table: "AppUsers");
        }
    }
}
