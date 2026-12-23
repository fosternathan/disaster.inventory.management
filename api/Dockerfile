FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
WORKDIR /src
COPY api/ ./api/
RUN dotnet restore api/Dims.slnx
RUN dotnet publish api/Dims.Api/Dims.Api.csproj \
    --configuration Release --no-restore --output /out
# Documentation never ships: fail the build if a Markdown file ended up in the published output.
RUN ! find /out -iname '*.md' | grep -q .

FROM mcr.microsoft.com/dotnet/aspnet:11.0 AS runtime
WORKDIR /app
COPY --from=build /out ./
ENV ASPNETCORE_URLS=http://+:8080
# Run as the image's built-in non-root user; local-disk document storage writes under App_Data, so that folder must belong to it.
RUN mkdir -p /app/App_Data && chown -R $APP_UID /app/App_Data
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "Dims.Api.dll"]
