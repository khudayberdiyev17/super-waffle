FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,target=/root/.npm npm ci --prefer-offline --no-audit --no-fund
COPY apps ./apps
RUN DATABASE_URL=postgresql://unused:unused@localhost/build npm run db:generate && npm run build
# The web app is static after the build; its packages are not needed at runtime (~220 MB less to
# copy and export, so rebuilds are faster). The API never imports them.
RUN cd node_modules && rm -rf @mui @emotion @popperjs react react-dom react-is react-refresh react-router react-router-dom react-transition-group vite @vitejs rollup @rollup \
 && rm -rf /app/apps/web/node_modules /app/apps/web/src

FROM postgres:17
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build /app /app
COPY docker-start.sh /usr/local/bin/edunis-start
RUN sed -i 's/\r$//' /usr/local/bin/edunis-start && chmod +x /usr/local/bin/edunis-start
WORKDIR /app/apps/api
RUN DATABASE_URL=postgresql://unused:unused@localhost/build /app/node_modules/.bin/prisma -v
ENTRYPOINT ["/usr/local/bin/edunis-start"]
