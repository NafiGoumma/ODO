FROM node:24-alpine
WORKDIR /app
# PDF çıktıları için Türkçe harfleri içeren yazı tipi
RUN apk add --no-cache font-dejavu
ENV PDF_FONT_REGULAR=/usr/share/fonts/dejavu/DejaVuSans.ttf \
    PDF_FONT_BOLD=/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf \
    MONGOMS_DISABLE_POSTINSTALL=1
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY . .
# Ayar şifreleme anahtarının kalıcı klasörü (docker-compose: secrets birimi)
RUN mkdir -p /app/secrets && chown node:node /app/secrets
USER node
EXPOSE 5000
CMD ["node", "docker-start.js"]
