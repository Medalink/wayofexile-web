FROM composer:2.11.1@sha256:8de2184c6de224f4689e8f80ed5f5edaf0030b6b8b7839a22a2bcb6722ac87d0 AS composer

FROM node:24.22.2-bookworm-slim@sha256:01d566e8d94d8c619591d78652babfccd3c6992a3dffa9ed5ab39e11cf6c70e9 AS assets
RUN npm install -g pnpm@12.21.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY vite.config.js ./
COPY resources/ resources/
COPY app/ app/
COPY public/ public/
RUN pnpm run build

FROM php:8.5.12-fpm-bookworm@sha256:eec275cd99580e0a6e103dd343a7c160c86917003f6b9bba2d4c75d82419c683 AS app

ENV DEBIAN_FRONTEND=noninteractive COMPOSER_ALLOW_SUPERUSER=1 COMPOSER_NO_INTERACTION=1

RUN apt-get update \
    && apt-get install -y --no-install-recommends unzip libpq-dev libicu-dev \
    && docker-php-ext-install -j4 pdo_pgsql pcntl intl \
    && pecl install redis-6.3.0 \
    && docker-php-ext-enable redis \
    && rm -rf /var/lib/apt/lists/* /tmp/pear

COPY --from=composer /usr/bin/composer /usr/local/bin/composer
COPY docker/prod/php.ini /usr/local/etc/php/conf.d/zz-wayofexile.ini
COPY docker/prod/fpm.conf /usr/local/etc/php-fpm.d/zz-wayofexile.conf
COPY docker/prod/entrypoint.sh /usr/local/bin/wayofexile-entrypoint

WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist

COPY . /app
COPY --from=assets /app/public/build /app/public/build

RUN export APP_KEY=base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA= APP_ENV=production \
    && mkdir -p storage/framework/cache storage/framework/sessions storage/framework/views storage/logs bootstrap/cache \
    && composer dump-autoload --no-dev --classmap-authoritative \
    && php artisan view:cache --no-interaction \
    && rm -rf /root/.composer \
    && chmod +x /usr/local/bin/wayofexile-entrypoint \
    && chown -R www-data:www-data storage bootstrap/cache

ENTRYPOINT ["wayofexile-entrypoint"]
CMD ["php-fpm"]
EXPOSE 9000
