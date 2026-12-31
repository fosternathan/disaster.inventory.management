# Disaster Inventory Management System (DIMS)

A web app for tracking the technology equipment used on disaster responses: what you have, where it is, who has it and what is on
its way.

Equipment is organized by **Disaster Response** and location. Staff receive cases, move them, issue items to people and take them
back, on a desktop or on a phone at the loading dock, with or without a connection.

## What it does

- **Inventory:** items and the cases that hold them, locations, vendors and physical counts, with printable barcode labels.
- **Shipping and receiving:** send and receive cases with a tracking number on each, and record anything missing or unexpected.
- **Issue and return:** issue equipment to a person, print or email a loan record for signature, and take items back.
- **Returns:** ship cases to vendors, chapters and other places outside the DRs, and bring them back when needed.
- **Staffing and reporting:** staff with their hotel and vehicle, situation reports, a dashboard and reports with export.
- **On the go:** installable on iPhone and Android, scans barcodes with the camera, and queues receiving, issues and returns
  while offline.
- **Access and accountability:** sign in with Microsoft or an emailed code, permissions for each Disaster Response, and audit
  and security logs.

The [feature guides](docs/features/README.md) show what is built.

## Built with

React and Fluent UI, an ASP.NET Core API, and SQL Server, deployed to Azure.

## Getting started

Install [Task](https://taskfile.dev) once (`winget install Task.Task` or `brew install go-task`), open a new terminal, then from
the repository root:

```bash
task setup          # install missing tools and dependencies
task stack:start    # SQL Server, API and web app
```

Open <http://localhost:5273>.

| Document | Contents |
|---|---|
| [Running and testing](docs/running.md) | Run modes, sample data, ports, email setup and tests |
| [Architecture](docs/architecture.md) | Project layout and data model |
| [Deployment](docs/deployment.md) | Step-by-step setup, CI/CD pipeline and Azure resources |

## Deployment

To run your own copy in Azure, follow the [step-by-step deployment instructions](docs/deployment.md#deploy-it-step-by-step).

## Contributing

Changes are welcome through pull requests. Start with the [contributor guide](CONTRIBUTING.md).

## License

[MIT](LICENSE)
