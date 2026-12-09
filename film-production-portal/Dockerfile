# Build from the monorepo root:
# docker build -f film-production-portal/Dockerfile -t 630motions .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/package.json
COPY client/package.json client/package.json
COPY film-production-portal/package.json film-production-portal/package.json
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server/package.json ./server/package.json
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/server/src ./server/src
COPY --from=build /app/server/knexfile.ts ./server/knexfile.ts
COPY --from=build /app/client/dist ./client/dist
COPY --from=build /app/film-production-portal/dist ./film-production-portal/dist
EXPOSE 4000
CMD ["node", "server/dist/server.js"]
