using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dims.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class DrOnlyRoles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "DrOnly",
                table: "RoleDefinitions",
                type: "bit",
                nullable: false,
                defaultValue: false);

            // The DR user has always been limited to the Disaster Responses they are on.
            migrationBuilder.Sql("UPDATE RoleDefinitions SET DrOnly = 1 WHERE Name = 'DrUser';");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DrOnly",
                table: "RoleDefinitions");
        }
    }
}
