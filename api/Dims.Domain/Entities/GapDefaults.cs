namespace Dims.Domain.Entities;

/// <summary>
/// The valid Group, Activity and Position combinations (GAP) of a person on a response, as lookup codes. Used to narrow the
/// dropdowns when issuing. Generated from the cloud prototype seed script `GAP.sql`.
/// </summary>
public static class GapDefaults
{
    public static readonly IReadOnlyList<(string Group, string? Activity, string? Position)> Combinations =
    [
        ("OperationsManagement", null, "DroDirectory"),
        ("OperationsManagement", null, "DeputyDirectory"),
        ("OperationsManagement", "Generalist", "Manager"),
        ("OperationsManagement", "Generalist", "Supervisor"),
        ("OperationsManagement", null, "CoordinatingOffice"),
        ("OperationsManagement", null, "ChiefOfStaff"),
        ("OperationsManagement", null, "ElectedOfficialLiaison"),
        ("OperationsManagement", null, "StaffAdvocate"),
        ("OperationsManagement", null, "AssistantDirector"),
        ("Response", "DisabilityIntegration", "Manager"),
        ("Response", "DisabilityIntegration", "Supervisor"),
        ("Response", "DisabilityIntegration", "ServiceAssociate"),
        ("Response", "DisasterActionTeam", "Manager"),
        ("Response", "DisasterActionTeam", "Supervisor"),
        ("Response", "DisasterActionTeam", "ServiceAssociate"),
        ("MassCare", null, "Chief"),
        ("MassCare", "Generalist", "Manager"),
        ("MassCare", "Feeding", "Manager"),
        ("MassCare", "Feeding", "Supervisor"),
        ("MassCare", "Feeding", "ServiceAssociate"),
        ("MassCare", "DistributionOfEmergencySupplies", "Manager"),
        ("MassCare", "DistributionOfEmergencySupplies", "Supervisor"),
        ("MassCare", "DistributionOfEmergencySupplies", "ServiceAssociate"),
        ("MassCare", "Reunification", "Manager"),
        ("MassCare", "Reunification", "Supervisor"),
        ("MassCare", "Reunification", "ServiceAssociate"),
        ("IndividualDisasterCare", "DisasterSpiritualCare", "Manager"),
        ("IndividualDisasterCare", "DisasterSpiritualCare", "Supervisor"),
        ("IndividualDisasterCare", "DisasterSpiritualCare", "ServiceAssociate"),
        ("IndividualDisasterCare", "DisasterMentalHealth", "Chief"),
        ("IndividualDisasterCare", "DisasterMentalHealth", "Manager"),
        ("IndividualDisasterCare", "DisasterMentalHealth", "Supervisor"),
        ("IndividualDisasterCare", "DisasterMentalHealth", "ServiceAssociate"),
        ("IndividualDisasterCare", "DisasterHealthServices", "Chief"),
        ("IndividualDisasterCare", "DisasterHealthServices", "Manager"),
        ("IndividualDisasterCare", "DisasterHealthServices", "Supervisor"),
        ("IndividualDisasterCare", "DisasterHealthServices", "ServiceAssociate"),
        ("Recovery", null, "Chief"),
        ("Recovery", "ClientCareProgram", "Manager"),
        ("Recovery", "ClientCareProgram", "Supervisor"),
        ("Recovery", "ClientCareProgram", "ServiceAssociate"),
        ("Recovery", "CommunityRecovery", "Manager"),
        ("Recovery", "CommunityRecovery", "Supervisor"),
        ("Recovery", "CommunityRecovery", "ServiceAssociate"),
        ("Recovery", "Reviewer", "ServiceAssociate"),
        ("StaffServices", null, "Chief"),
        ("StaffServices", "Generalist", "Manager"),
        ("StaffServices", "Training", "Manager"),
        ("StaffServices", "Training", "Supervisor"),
        ("StaffServices", "Training", "ServiceAssociate"),
        ("StaffServices", "LocalCommunityVolunteers", "Manager"),
        ("StaffServices", "LocalCommunityVolunteers", "Supervisor"),
        ("StaffServices", "LocalCommunityVolunteers", "ServiceAssociate"),
        ("StaffServices", "StaffPlanningSupport", "Manager"),
        ("StaffServices", "StaffPlanningSupport", "Supervisor"),
        ("StaffServices", "StaffPlanningSupport", "ServiceAssociate"),
        ("StaffServices", "EventBasedVolunteers", "Manager"),
        ("StaffServices", "EventBasedVolunteers", "Supervisor"),
        ("StaffServices", "EventBasedVolunteers", "ServiceAssociate"),
        ("StaffServices", "StaffRelations", "Manager"),
        ("StaffServices", "StaffRelations", "Supervisor"),
        ("StaffServices", "StaffRelations", "ServiceAssociate"),
        ("Logistics", null, "Chief"),
        ("Logistics", "Generalist", "Manager"),
        ("Logistics", "Facilities", "Manager"),
        ("Logistics", "Facilities", "Supervisor"),
        ("Logistics", "Facilities", "ServiceAssociate"),
        ("Logistics", "Transportation", "Manager"),
        ("Logistics", "Transportation", "Supervisor"),
        ("Logistics", "Transportation", "ServiceAssociate"),
        ("Logistics", "Supply", "Manager"),
        ("Logistics", "Supply", "Supervisor"),
        ("Logistics", "Supply", "ServiceAssociate"),
        ("Logistics", "InKindDonations", "Manager"),
        ("Logistics", "InKindDonations", "Supervisor"),
        ("Logistics", "InKindDonations", "ServiceAssociate"),
        ("Logistics", "Procurement", "Manager"),
        ("Logistics", "Procurement", "Supervisor"),
        ("Logistics", "Procurement", "ServiceAssociate"),
        ("Logistics", "LifeSafetyAssetProtection", "Manager"),
        ("Logistics", "LifeSafetyAssetProtection", "Supervisor"),
        ("Logistics", "LifeSafetyAssetProtection", "ServiceAssociate"),
        ("Logistics", "Warehousing", "Manager"),
        ("Logistics", "Warehousing", "Supervisor"),
        ("Logistics", "Warehousing", "ServiceAssociate"),
        ("DisasterServicesTechnology", null, "Chief"),
        ("DisasterServicesTechnology", "Generalist", "Manager"),
        ("DisasterServicesTechnology", "Communications", "Manager"),
        ("DisasterServicesTechnology", "Communications", "Supervisor"),
        ("DisasterServicesTechnology", "Communications", "ServiceAssociate"),
        ("DisasterServicesTechnology", "ComputerOperations", "Manager"),
        ("DisasterServicesTechnology", "ComputerOperations", "Supervisor"),
        ("DisasterServicesTechnology", "ComputerOperations", "ServiceAssociate"),
        ("DisasterServicesTechnology", "Networking", "Manager"),
        ("DisasterServicesTechnology", "Networking", "Supervisor"),
        ("DisasterServicesTechnology", "Networking", "ServiceAssociate"),
        ("DisasterServicesTechnology", "CustomerService", "Manager"),
        ("DisasterServicesTechnology", "CustomerService", "Supervisor"),
        ("DisasterServicesTechnology", "CustomerService", "ServiceAssociate"),
        ("InformationPlanning", "Generalist", "Manager"),
        ("InformationPlanning", "Generalist", "Supervisor"),
        ("InformationPlanning", "Generalist", "ServiceAssociate"),
        ("InformationPlanning", "DisasterAssessment", "Manager"),
        ("InformationPlanning", "DisasterAssessment", "Supervisor"),
        ("InformationPlanning", "DisasterAssessment", "ServiceAssociate"),
        ("ExternalRelations", "GovernmentOperations", "Chief"),
        ("ExternalRelations", "GovernmentOperations", "Manager"),
        ("ExternalRelations", "GovernmentOperations", "Supervisor"),
        ("ExternalRelations", "GovernmentOperations", "ServiceAssociate"),
        ("ExternalRelations", "PublicAffairs", "Chief"),
        ("ExternalRelations", "PublicAffairs", "Manager"),
        ("ExternalRelations", "PublicAffairs", "Supervisor"),
        ("ExternalRelations", "PublicAffairs", "ServiceAssociate"),
        ("ExternalRelations", "CommunityEngagementPartnerships", "Chief"),
        ("ExternalRelations", "CommunityEngagementPartnerships", "Manager"),
        ("ExternalRelations", "CommunityEngagementPartnerships", "Supervisor"),
        ("ExternalRelations", "CommunityEngagementPartnerships", "ServiceAssociate"),
        ("ExternalRelations", "AdvancedPublicAffairsTeam", "Manager"),
        ("ExternalRelations", "AdvancedPublicAffairsTeam", "Supervisor"),
        ("ExternalRelations", "AdvancedPublicAffairsTeam", "ServiceAssociate"),
        ("ExternalRelations", "Fundraising", "Manager"),
        ("ExternalRelations", "Fundraising", "Supervisor"),
        ("ExternalRelations", "Fundraising", "ServiceAssociate"),
        ("Finance", null, "Chief"),
    ];

    /// <summary>
    /// Why this choice is not a valid combination, or null when it is. A value an administrator has added, which the table does
    /// not know, is not held to it.
    /// </summary>
    public static string? Problem(string group, string? activity, string? position)
    {
        var rows = Combinations.Where(c => c.Group == group).ToList();
        if (rows.Count == 0) return null;
        var knownPosition = !string.IsNullOrEmpty(position) && Combinations.Any(c => c.Position == position);
        if (string.IsNullOrEmpty(activity))
        {
            if (rows.All(c => c.Activity is null) || (knownPosition && rows.Any(c => c.Activity is null && c.Position == position))) return null;
            return "Choose the activity.";
        }
        if (Combinations.Any(c => c.Activity == activity) && rows.All(c => c.Activity != activity)) return "That activity is not part of the group.";
        if (knownPosition && rows.Where(c => c.Activity == activity).ToList() is { Count: > 0 } under && under.All(c => c.Position != position))
            return "That position is not part of the group and activity.";
        return null;
    }
}
