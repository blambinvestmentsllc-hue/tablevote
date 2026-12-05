FROM node:24-slim
ENV NODE_ENV=production PORT=3000 DB_PATH=/data/tablevote.sqlite
WORKDIR /app
COPY package.json server.mjs places.mjs ./
COPY index.html app.js style.css icon.svg supper.webp us-zcta.csv.gz ./
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
VOLUME ["/data"]
CMD ["node","server.mjs"]
