FROM node:22-alpine

WORKDIR /app

# Create /data directory for SQLite audit database
RUN mkdir -p /data

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

EXPOSE 3000

VOLUME ["/data"]

CMD ["node", "server.js"]
