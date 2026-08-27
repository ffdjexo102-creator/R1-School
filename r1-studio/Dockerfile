# R1 Studio — Theia browser app (production)
FROM node:20-bullseye AS build
WORKDIR /app/r1-studio
RUN corepack enable
COPY package.json lerna.json yarn.lock* ./
COPY browser-app/package.json browser-app/
COPY electron-app/package.json electron-app/
COPY extensions ./extensions
RUN yarn install --frozen-lockfile || yarn install
RUN yarn build:extensions
RUN yarn build:browser

FROM node:20-bullseye-slim
WORKDIR /app/r1-studio
COPY --from=build /app/r1-studio/browser-app ./browser-app
COPY --from=build /app/r1-studio/node_modules ./node_modules
EXPOSE 3001
ENV NODE_ENV=production
ENV R1_WORKSPACE_ROOT=/home/theia/workspace
ENV R1_UNIVERSITY_URL=http://host.docker.internal:3000
CMD ["yarn", "--cwd", "browser-app", "start"]
