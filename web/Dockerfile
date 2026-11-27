FROM node:22-bookworm-slim AS build
WORKDIR /app
ARG VITE_API_URL=
ENV VITE_API_URL=$VITE_API_URL
COPY package.json package-lock.json* ./
# Windows lockfile optional deps (rollup-win32) Alpine/musl ile uyumsuz;
# clean install ile Linux native binary alınır.
RUN rm -f package-lock.json \
 && npm install \
 && npm install --no-save @rollup/rollup-linux-x64-gnu
COPY . .
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=5 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
CMD ["nginx", "-g", "daemon off;"]
