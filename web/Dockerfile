FROM node:22-alpine
WORKDIR /app
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
EXPOSE 5273
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
