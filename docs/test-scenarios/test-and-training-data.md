# Test scenarios: test and training data

What it does: [test-and-training-data.md](../features/test-and-training-data.md). How scenarios work: [test-scenarios.md](../test-scenarios.md).

## Covered by the sample data

| # | Scenario | Sample data (tornado DR unless noted) | API test (`ScenarioSeedTests`) | Screen (phase) |
|---|---|---|---|---|
| 18 | Training: empty numbered DRs for trainees | `99{n}-{fiscal year}` named "Training Disaster Response {n}", each with only a headquarters | `Training_data_is_the_same_scenario...`; SQL Server `The_training_data_loads...` | Test and Training Data (1) |
| 19 | Sample data is consistent: status matches location, issues match status, case children share the case's DR | every item | `Every_item_is_in_exactly_the_state_its_status_says` | n/a |
| 20 | Resetting replaces the sample data without duplicating it | n/a | `Reseeding_replaces...`, SQL Server `The_sample_data_loads...` | Test and Training Data (1) |
