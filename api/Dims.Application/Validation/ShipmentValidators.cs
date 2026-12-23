using FluentValidation;
using Dims.Application.Dtos;

namespace Dims.Application.Validation;

public class CreateShipmentValidator : AbstractValidator<CreateShipmentDto>
{
    public CreateShipmentValidator()
    {
        ClassLevelCascadeMode = CascadeMode.Stop;
        RuleFor(s => s.FromLocationId).GreaterThan(0).WithMessage("Choose where the shipment comes from.");
        RuleFor(s => s.ToLocationId).GreaterThan(0).WithMessage("Choose where the shipment is going.");
        RuleFor(s => s).Must(s => s.FromLocationId != s.ToLocationId).WithMessage("A shipment must go to a different location.");
        RuleFor(s => s).Must(s => (s.Cases?.Count ?? 0) + (s.ExpectedCases?.Count ?? 0) > 0).WithMessage("Add at least one case.");
        RuleFor(s => s).Must(s => (s.Cases?.Count ?? 0) == 0 || (s.ExpectedCases?.Count ?? 0) == 0)
            .WithMessage("A shipment lists either cases to send or cases expected, not both.");
        RuleForEach(s => s.Cases).ChildRules(c =>
        {
            c.RuleFor(x => x.CaseItemId).GreaterThan(0).WithMessage("Choose a case.");
            c.RuleFor(x => x.TrackingNumber).MaximumLength(60).WithMessage("A tracking number can be at most 60 characters.");
            c.RuleFor(x => x.CarrierCode).MaximumLength(50).WithMessage("The carrier can be at most 50 characters.");
        });
        RuleForEach(s => s.ExpectedCases).ChildRules(c =>
        {
            c.RuleFor(x => x.ItemNumber).Must(n => !string.IsNullOrWhiteSpace(n)).WithMessage("A case needs an item number.");
            c.RuleFor(x => x.ItemNumber).MaximumLength(50).WithMessage("Item number can be at most 50 characters.");
            c.RuleFor(x => x.ItemTypeId).GreaterThan(0).WithMessage("A case needs an item type.");
            c.RuleFor(x => x.TrackingNumber).MaximumLength(60).WithMessage("A tracking number can be at most 60 characters.");
            c.RuleFor(x => x.CarrierCode).MaximumLength(50).WithMessage("The carrier can be at most 50 characters.");
            c.RuleForEach(x => x.Items).ChildRules(i =>
            {
                i.RuleFor(y => y.ItemNumber).Must(n => !string.IsNullOrWhiteSpace(n)).WithMessage("Every item needs an item number.");
                i.RuleFor(y => y.ItemNumber).MaximumLength(50).WithMessage("Item number can be at most 50 characters.");
                i.RuleFor(y => y.ItemTypeId).GreaterThan(0).WithMessage("Every item needs an item type.");
                i.RuleFor(y => y.SerialNumber).MaximumLength(200).WithMessage("Serial number can be at most 200 characters.");
            });
        });
    }
}

public class CaseTrackingValidator : AbstractValidator<CaseTrackingDto>
{
    public CaseTrackingValidator()
    {
        ClassLevelCascadeMode = CascadeMode.Stop;
        RuleFor(t => t.TrackingNumber).Must(n => !string.IsNullOrWhiteSpace(n)).WithMessage("Tracking number is required.");
        RuleFor(t => t.TrackingNumber).MaximumLength(60).WithMessage("A tracking number can be at most 60 characters.");
        RuleFor(t => t.CarrierCode).Must(n => !string.IsNullOrWhiteSpace(n)).WithMessage("Carrier is required.");
        RuleFor(t => t.CarrierCode).MaximumLength(50).WithMessage("The carrier can be at most 50 characters.");
    }
}

public class ReceiveCaseValidator : AbstractValidator<ReceiveCaseDto>
{
    public ReceiveCaseValidator()
    {
        ClassLevelCascadeMode = CascadeMode.Stop;
        RuleFor(r => r.ReceivedItemIds).NotNull().WithMessage("List the items that arrived.");
        RuleFor(r => r.Note).MaximumLength(500).WithMessage("The note can be at most 500 characters.");
    }
}
