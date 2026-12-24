FROM postgres:17-alpine
RUN apk add --no-cache nodejs && mkdir -p /backups && chown postgres:postgres /backups
COPY infrastructure/archive.mjs /opt/archive.mjs
USER postgres
ENTRYPOINT ["node","/opt/archive.mjs"]
