FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY sample_docs ./sample_docs

USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
