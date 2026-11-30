# Imagen mínima (~45 MB) para servir Flow como sitio estático
FROM caddy:2-alpine

COPY Caddyfile /etc/caddy/Caddyfile
COPY index.html styles.css app.js sw.js manifest.webmanifest icon.svg /srv/

ENV PORT=8080
EXPOSE 8080

CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
