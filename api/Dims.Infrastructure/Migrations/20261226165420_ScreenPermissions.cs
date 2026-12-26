using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dims.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class ScreenPermissions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "Access",
                table: "RoleScreenAccess",
                type: "nvarchar(30)",
                maxLength: 30,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "nvarchar(10)",
                oldMaxLength: 10);

            // These settings were never enforced before, so the built-in roles start from what they can already do.
            migrationBuilder.Sql("""
                UPDATE a SET a.Access = CASE WHEN r.Name = 'Viewer' THEN 'View' ELSE 'View,Add,Edit,Delete' END
                FROM RoleScreenAccess a JOIN RoleDefinitions r ON r.Id = a.RoleDefinitionId
                WHERE r.IsBuiltIn = 1;
                UPDATE RoleScreenAccess SET Access = 'View,Add,Edit,Delete' WHERE Access = 'Edit';
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "Access",
                table: "RoleScreenAccess",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "nvarchar(30)",
                oldMaxLength: 30);
        }
    }
}
