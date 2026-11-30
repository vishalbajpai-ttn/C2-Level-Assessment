FROM node:22-alpine AS build

WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
# Vite reads LLM_PROVIDER / model names from the repo-root .env (see vite.config.js).
COPY .env.example ../.env
# cases.js imports eval sources and the answer key at build time.
COPY eval/cases.js eval/run.js ../eval/
COPY test_questions_all.md ../

RUN npm run build

FROM nginx:1.27-alpine

COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html

EXPOSE 80