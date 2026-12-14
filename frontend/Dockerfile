FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund && chown -R node:node /app
USER node
COPY --chown=node:node . .
RUN npm run build
# Derlenmiş arayüz sunulur; /api istekleri API kapsayıcısına yönlendirilir (vite.config.js: API_TARGET)
ENV API_TARGET=http://api:5000
EXPOSE 8080
CMD ["node_modules/.bin/vite", "preview", "--host", "0.0.0.0", "--port", "8080", "--strictPort"]
