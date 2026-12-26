FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
EXPOSE 3001
# Listen on all container interfaces; the published port is what limits exposure.
ENV FIRE_BIND_HOST=0.0.0.0
# nosemgrep: dockerfile.security.missing-user.missing-user -- the project folder is mounted over /app; tracked in nitsuah/fire#893
CMD ["npm", "start"]
