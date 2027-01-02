# Contributing to DIMS

Thank you for helping. Bug reports, fixes, tests and documentation are all welcome. For anything larger than a small fix, open an
[issue](https://github.com/fosternathan/disaster.inventory.management/issues) first, so the approach is agreed before you build it.
Ideas already noted are in the [backlog](docs/backlog.md).

## How changes get in

Every contribution comes through a pull request to `main`. Only the maintainer can push to or merge into `main`, and a GitHub rule
enforces this. The maintainer reviews each pull request and merges it.

1. Fork the repository and clone your fork.
2. Create a branch from the latest `main`, for example `feature/count-sheet` or `docs/contributor-guide`.
3. Make one focused change, with its tests and documentation.
4. Run the [checks](#before-you-open-a-pull-request).
5. Push to your fork and open a pull request to `main`. Say what changed, why, and how you tested it.

## Run it locally

You need the .NET SDK 11, Node 22 and Docker.

```powershell
docker compose up -d sqlserver
dotnet run --project api/Dims.Api
```

In a second terminal:

```powershell
cd web
npm ci
npm run dev
```

Open <http://localhost:5273>. [Running and testing](docs/running.md) covers sample data, sign-in codes, ports and the other ways to
run it. [Architecture](docs/architecture.md) explains the project layout.

## Conventions

The full standards are checklists in [`.claude/skills`](.claude/skills), written for people and AI assistants alike. Read the one
that fits your change:

| Changing | Standard |
|---|---|
| An API endpoint | [API endpoints](.claude/skills/api-endpoint-standard/SKILL.md) |
| A screen, dialog or form | [UI](.claude/skills/ui-standard/SKILL.md) |
| A list or grid | [Grids](.claude/skills/grid-standard/SKILL.md) |
| An entity or the database | [Migrations](.claude/skills/ef-migration-standard/SKILL.md) |
| Sign-in, roles, secrets, uploads or infrastructure | [Security](.claude/skills/security-review-standard/SKILL.md) |
| Any behavior | [Testing](.claude/skills/testing-standard/SKILL.md) and [documentation](.claude/skills/docs-standard/SKILL.md) |

The rules that matter most:

- **Equipment data belongs to a Disaster Response.** Every query and write is limited to what the caller is assigned to, with a test
  that another Disaster Response's data cannot be reached.
- **A feature needs all three:** sample data for its scenarios, unit tests and end-to-end tests. Add each scenario to
  its feature's file in the [test scenarios](docs/test-scenarios.md).
- **Documentation changes with the code.** Update the page in [docs/features](docs/features/README.md) in the same pull request.
- **Screens work on phones, tablets and desktops.** Offline actions need tests for queueing, syncing and conflicts.
- **Never edit a migration that has been pushed.** Add a new one.
- **Never commit secrets, real people's details or Access databases.** Use made-up data, as in [seed data](docs/seed-data.md).
- If you change a skill, make the same change in `.agents/skills`.

## Before you open a pull request

From the repository root, with Docker running:

```powershell
dotnet format api/Dims.slnx --verify-no-changes
dotnet test api/Dims.slnx -c Release
npm run lint:ci --prefix web
npm run test:coverage --prefix web
npm run build --prefix web
```

Also run the end-to-end tests for what you changed; they need a running copy of the app, as described in
[Running and testing](docs/running.md#tests).

## What happens on a pull request

GitHub Actions runs these on every pull request. A first-time contributor's run waits for the maintainer to approve it.

- API formatting, unit tests and a coverage minimum
- SQL Server tests
- Web lint, unit tests, a coverage minimum and the build
- End-to-end tests in a browser
- Validation of the Azure templates
- Security scans for vulnerable packages, committed secrets and unsafe configuration

Fix a failing check rather than re-running it and hoping. A pull request never deploys anything.

## Deployment

Only the maintainer deploys this repository's Test site. A fork does not receive its secrets or settings and cannot deploy to it.

To run your own copy in Azure, use your fork with your own Azure subscription and settings, and follow the
[step-by-step deployment instructions](docs/deployment.md#deploy-it-step-by-step).

## Report a bug

Open an [issue](https://github.com/fosternathan/disaster.inventory.management/issues) with what you did, what you expected, what
happened, and your browser or device. Leave out real names, phone numbers, serial numbers and anything else private.

**Security problems:** do not use a public issue or pull request.
[Report it privately](https://github.com/fosternathan/disaster.inventory.management/security/advisories/new) instead; only the
maintainer sees it.

## License

The project is under the [MIT license](LICENSE). By contributing, you agree that your contribution is under the same license.
