FROM node:20-alpine
WORKDIR /app
COPY package.json proxy.js ./
EXPOSE 3000
CMD ["node", "index.js"]