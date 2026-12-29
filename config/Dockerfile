FROM node:22-alpine
WORKDIR /app
RUN apk add --no-cache su-exec
COPY package*.json ./
RUN npm install
COPY . .
EXPOSE 3001
# Listen on all container interfaces; the published port is what limits exposure.
ENV FIRE_BIND_HOST=0.0.0.0
COPY --chmod=755 config/docker-entrypoint.sh /usr/local/bin/fire-entrypoint
RUN mkdir -p /app/data && chown node:node /app/data
USER node
ENTRYPOINT ["fire-entrypoint"]
CMD ["npm", "start"]
