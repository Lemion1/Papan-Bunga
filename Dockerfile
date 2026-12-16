FROM node:22-slim

WORKDIR /app

COPY package*.json ./
COPY packages/vector-engine/package.json ./packages/vector-engine/
COPY apps/server/package.json ./apps/server/
COPY apps/client/package.json ./apps/client/

RUN npm install --include=dev

COPY . .

RUN npm run build
RUN mkdir -p /app/apps/server/data /app/apps/server/storage/fonts /app/apps/server/storage/svgs

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080

EXPOSE 8080

CMD ["npm", "run", "host:fast"]
