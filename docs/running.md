# Running DIMS locally

Requirements: .NET SDK 11, Node 22, Docker (SQL Server and the SQL Server tests), and for Azure work the Azure CLI, Terraform and Bicep.

```powershell
docker compose up -d sqlserver                # SQL Server on localhost
dotnet run --project api/Dims.Api        # https://localhost:7233, Development environment, applies migrations
cd web; npm ci; npm run dev              # http://localhost:5273
```

In Development the API creates the sample users and shows Swagger. To load the sample data run `dotnet run --project api/Dims.Api -- seed`, or use **Test and Training Data** as an administrator.

## Ports

DIMS uses its own ports so it can run beside Lodging Ops (which uses SQL 1433, API 7133/5014 and web 5173).

| What | DIMS | Lodging Ops |
|---|---|---|
| SQL Server (host port) | 14333 | 1433 |
| API (`dotnet run`) | https 7233, http 5214 | 7133, 5014 |
| API in Docker | 8180 | 8080 |
| Web (Vite dev and preview) | 5273 | 5173 |

The Development connection string and CORS origin are in `api/Dims.Api/appsettings.Development.json`, and the web app's API address is `web/.env` (`VITE_API_BASE_URL`).

## Email (sign-in codes)

Email is set up the same way as Lodging Ops: the SMTP host, port, username and password are secrets, never settings files. Locally they are .NET user secrets under `Email:SmtpHost`, `Email:SmtpPort`, `Email:SmtpUsername` and `Email:SmtpPassword`:

```powershell
dotnet user-secrets set "Email:SmtpHost" "<host>" --project api/Dims.Api
dotnet user-secrets set "Email:SmtpPort" "587" --project api/Dims.Api
dotnet user-secrets set "Email:SmtpUsername" "<username>" --project api/Dims.Api
dotnet user-secrets set "Email:SmtpPassword" "<password>" --project api/Dims.Api
```

In Azure they live in Key Vault as `Email--SmtpHost` and so on; `scripts/Set-AppSecrets.ps1` prompts for them. Mail from a local run is prefixed `[Local]` and from the hosted Test environment `[Test]`.

### Docker

The API container (`task stack:start`) cannot read user secrets, and it does not use Key Vault locally. `task stack:start` first copies your `Email:*` user secrets into `.env.docker`, which Git and the Docker build ignore. It holds the SMTP password in plain text, as the user secrets file does. Without the task, run `task setup:docker-email`, or write the file yourself with lines such as `Email__SmtpHost='<host>'`; a file without the generated header is left alone. Run `task stack:start` again after a change.

### Sender address

Mail also needs a sender address: an address your SMTP account is allowed to send as. Use the same one as Lodging Ops (on its Settings page, "Email From"). It is not a credential, so locally it is the user secret `Email:FromAddress`:

```powershell
dotnet user-secrets set "Email:FromAddress" "<address>" --project api/Dims.Api
```

On startup the API copies it into the `EmailFrom` setting if that is blank; later changes are made on the Settings page. Without it no mail can be sent: the API logs "The EmailFrom setting has not been set" and, in Development, prints the sign-in code in its console instead. `task setup` runs `task setup:email`, which reports whether it is set and sets it from the `EMAIL_FROM_ADDRESS` environment variable if you give one.

Note: `Dims.Api` currently has the same `UserSecretsId` as Lodging Ops (it was copied), so both apps read one secrets store on this machine. That is why mail already configured for Lodging Ops works here, and also why a key set for one (for example `Auth:BootstrapAdminEmail`) applies to the other.

The same sharing can silently break sign-in: Lodging Ops' secrets include `Cors:AllowedOrigins:0 = http://localhost:5173`, which replaces DIMS's own `http://localhost:5273` from `appsettings.Development.json`, so the browser blocks every request from the DIMS web app (nothing reaches the API, and the sign-in code is never requested). Add DIMS's origin as a second entry and restart the API:

```powershell
dotnet user-secrets set "Cors:AllowedOrigins:1" "http://localhost:5273" --project api/Dims.Api
```

## Tests

| What | Command | Notes |
|---|---|---|
| API unit and controller tests | `dotnet test api/Dims.Tests -c Release` | In-memory database |
| SQL Server tests | `dotnet test api/Dims.Tests.SqlServer -c Release` | Docker; migrations, row versions, constraints, seed on real SQL Server |
| Frontend | `cd web; npx vitest run` | `npm run test:coverage` enforces the floors in `vitest.config.ts` |
| Lint and types | `npx oxlint --max-warnings 69` and `npx tsc -b` | |
| End to end | `cd web; npm run test:e2e` | Needs the API in the Test environment with sample data and `TestSignIn:Key`; CI does this in the `e2e` job |
| Format | `dotnet format api/Dims.slnx --verify-no-changes` | |

Stop `Dims.Api` (by process id) before building if it holds the DLLs.

## After changing entities

`dotnet ef migrations add <Name> --project api/Dims.Infrastructure --startup-project api/Dims.Api --configuration Release`, then run the SQL Server tests (they fail if the migrations and the model differ).
