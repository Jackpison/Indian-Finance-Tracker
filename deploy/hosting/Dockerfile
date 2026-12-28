FROM nginx:alpine
COPY deploy/hosting/nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html robots.txt version.json sw.js manifest.webmanifest /usr/share/nginx/html/
COPY css /usr/share/nginx/html/css
COPY js /usr/share/nginx/html/js
COPY assets /usr/share/nginx/html/assets
COPY vendor /usr/share/nginx/html/vendor
COPY CHANGELOG.md /usr/share/nginx/html/assets/changelog.md
EXPOSE 80
