using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dims.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class RenameCoordinatingOfficePosition : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("UPDATE Staff SET PositionCode = 'CoordinatingOffice' WHERE PositionCode = 'RedCrossCoordinatingOffice';");
            migrationBuilder.Sql("UPDATE IssueRecords SET PositionCode = 'CoordinatingOffice' WHERE PositionCode = 'RedCrossCoordinatingOffice';");
            migrationBuilder.Sql("UPDATE LookupValues SET Name = 'Coordinating Office' WHERE Category = 'StaffPosition' AND Code = 'RedCrossCoordinatingOffice' AND Name = 'Red Cross Coordinating Office';");
            migrationBuilder.Sql("UPDATE LookupValues SET Code = 'CoordinatingOffice' WHERE Category = 'StaffPosition' AND Code = 'RedCrossCoordinatingOffice';");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("UPDATE Staff SET PositionCode = 'RedCrossCoordinatingOffice' WHERE PositionCode = 'CoordinatingOffice';");
            migrationBuilder.Sql("UPDATE IssueRecords SET PositionCode = 'RedCrossCoordinatingOffice' WHERE PositionCode = 'CoordinatingOffice';");
            migrationBuilder.Sql("UPDATE LookupValues SET Name = 'Red Cross Coordinating Office' WHERE Category = 'StaffPosition' AND Code = 'CoordinatingOffice' AND Name = 'Coordinating Office';");
            migrationBuilder.Sql("UPDATE LookupValues SET Code = 'RedCrossCoordinatingOffice' WHERE Category = 'StaffPosition' AND Code = 'CoordinatingOffice';");
        }
    }
}
