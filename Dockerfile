# HomeBite production image (Railway builds this file).
# The same image runs the web process (default command) and the jobs worker
# (second Railway service with the command `npx tsx src/worker/index.ts`).
# APP_ENV is not baked in: set it as a service variable (test for the demo site).
# The startup check in src/server/boot.ts refuses unsafe production settings (see .env.example).
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
COPY prisma ./prisma
RUN npm ci --include=dev

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx prisma generate && npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/server.ts ./server.ts
COPY --from=build /app/next.config.ts ./next.config.ts
COPY --from=build /app/tsconfig.json ./tsconfig.json
COPY --from=build /app/src ./src
COPY --from=build /app/seed-assets ./seed-assets
# `npm start` (web and worker in one service) runs scripts/ensure-env.ts first
COPY --from=build /app/scripts ./scripts
EXPOSE 3000
CMD ["sh", "-c", "npx prisma migrate deploy && npx tsx server.ts"]
