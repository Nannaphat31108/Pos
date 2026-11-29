# ขายคล่อง POS — PHP 8.3 + Apache พร้อม pdo_pgsql, pdo_sqlite, zip, curl
FROM php:8.3-apache

RUN apt-get update \
 && apt-get install -y --no-install-recommends libpq-dev libsqlite3-dev libzip-dev libcurl4-openssl-dev \
 && docker-php-ext-install pdo_pgsql pdo_sqlite zip curl \
 && apt-get purge -y --auto-remove \
 && rm -rf /var/lib/apt/lists/*

RUN a2enmod rewrite headers \
 && sed -ri 's/AllowOverride None/AllowOverride All/g' /etc/apache2/apache2.conf \
 && echo 'ServerName localhost' > /etc/apache2/conf-available/servername.conf && a2enconf servername \
 && { echo 'expose_php=Off'; echo 'display_errors=Off'; echo 'log_errors=On'; echo 'date.timezone=Asia/Bangkok'; echo 'upload_max_filesize=8M'; echo 'post_max_size=12M'; } > /usr/local/etc/php/conf.d/khaiklong.ini

WORKDIR /var/www/html
COPY . /var/www/html/
RUN rm -rf tests .git && mkdir -p data && chown -R www-data:www-data data \
 && chmod +x docker/entrypoint.sh

ENV PORT=10000
EXPOSE 10000
ENTRYPOINT ["docker/entrypoint.sh"]
CMD ["apache2-foreground"]
