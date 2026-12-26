FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY --from=build /app/server.js ./server.js
COPY firebase-applet-config.json ./firebase-applet-config.json
COPY public ./public
COPY migrations ./migrations
RUN mkdir -p /data
ENV BILLING_STORE_PATH=/data
EXPOSE 3000
CMD ["node", "server.js"]
