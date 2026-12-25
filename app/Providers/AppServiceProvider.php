<?php

namespace App\Providers;

use App\Actions\Release\GetDesktopReleaseAction;
use App\Http\Middleware\AuthenticateInstall;
use App\Models\Install;
use App\Models\WarmapRoomMember;
use App\Support\DesktopDownload;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Events\DiagnosingHealth;
use Illuminate\Http\Middleware\TrustProxies;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\View;
use Illuminate\Support\ServiceProvider;
use Illuminate\View\View as RenderedView;

final class AppServiceProvider extends ServiceProvider
{
    public function register(): void {}

    public function boot(): void
    {
        Model::preventLazyLoading(! $this->app->isProduction());
        Model::preventSilentlyDiscardingAttributes(! $this->app->isProduction());

        Event::listen(DiagnosingHealth::class, static fn () => DB::select('select 1'));

        View::composer(['layouts.app', 'home'], function (RenderedView $view): void {
            $view->with('download', DesktopDownload::from($this->app->make(GetDesktopReleaseAction::class)->handle()));
        });

        $trustedProxies = config('wayofexile.trusted_proxies');
        if (is_string($trustedProxies) || is_array($trustedProxies)) {
            TrustProxies::at($trustedProxies);
        }

        RateLimiter::for('wayofexile-register', function (Request $request): Limit {
            $perHour = (int) config('wayofexile.rates.register_per_hour', 20);

            return Limit::perHour($perHour)->by((string) $request->ip());
        });

        RateLimiter::for('wayofexile-sync', function (Request $request): array {
            $perMinute = (int) config('wayofexile.rates.sync_per_minute', 30);
            $install = $request->attributes->get(AuthenticateInstall::REQUEST_ATTRIBUTE);
            $installKey = $install instanceof Install ? $install->install_id : (string) $request->ip();

            return [
                Limit::perMinute($perMinute)->by('install:'.$installKey),
                Limit::perMinute($perMinute * 2)->by('ip:'.(string) $request->ip()),
            ];
        });

        RateLimiter::for('wayofexile-link-code', function (Request $request): Limit {
            $perHour = (int) config('wayofexile.rates.link_code_per_hour', 20);
            $install = $request->attributes->get(AuthenticateInstall::REQUEST_ATTRIBUTE);
            $key = $install instanceof Install ? 'install:'.$install->install_id : 'ip:'.(string) $request->ip();

            return Limit::perHour($perHour)->by($key);
        });

        RateLimiter::for('wayofexile-link-redeem', function (Request $request): Limit {
            $perMinute = (int) config('wayofexile.rates.link_redeem_per_minute', 10);

            return Limit::perMinute($perMinute)->by((string) $request->ip());
        });

        RateLimiter::for('room-create', static fn (Request $request) => Limit::perHour(
            (int) config('wayofexile.rates.room_create_per_hour')
        )->by((string) $request->ip()));

        RateLimiter::for('room-join', static fn (Request $request) => Limit::perMinute(
            (int) config('wayofexile.rates.room_join_per_minute')
        )->by((string) $request->ip()));

        foreach (['read', 'mutate'] as $scope) {
            RateLimiter::for('room-'.$scope, static function (Request $request) use ($scope): Limit {
                $member = $request->attributes->get(WarmapRoomMember::class);

                return Limit::perMinute((int) config("wayofexile.rates.room_{$scope}_per_minute"))->by('member:'.$member->id);
            });
        }

        RateLimiter::for('wayofexile-public', function (Request $request): Limit {
            $perMinute = (int) config('wayofexile.rates.public_per_minute', 120);

            return Limit::perMinute($perMinute)->by((string) $request->ip());
        });

        RateLimiter::for('guild-create', function (Request $request): Limit {
            $perHour = (int) config('wayofexile.rates.guild_create_per_hour', 10);
            $install = $request->attributes->get(AuthenticateInstall::REQUEST_ATTRIBUTE);
            $key = $install instanceof Install ? 'install:'.$install->install_id : 'ip:'.(string) $request->ip();

            return Limit::perHour($perHour)->by($key);
        });

        RateLimiter::for('guild-join', function (Request $request): Limit {
            $perMinute = (int) config('wayofexile.rates.guild_join_per_minute', 15);
            $install = $request->attributes->get(AuthenticateInstall::REQUEST_ATTRIBUTE);
            $key = $install instanceof Install ? 'install:'.$install->install_id : 'ip:'.(string) $request->ip();

            return Limit::perMinute($perMinute)->by($key);
        });

        RateLimiter::for('guild-mutate', function (Request $request): Limit {
            $perMinute = (int) config('wayofexile.rates.guild_mutate_per_minute', 30);
            $install = $request->attributes->get(AuthenticateInstall::REQUEST_ATTRIBUTE);
            $key = $install instanceof Install ? 'install:'.$install->install_id : 'ip:'.(string) $request->ip();

            return Limit::perMinute($perMinute)->by($key);
        });

        RateLimiter::for('wayofexile-install-characters', function (Request $request): Limit {
            $perMinute = (int) config('wayofexile.rates.install_characters_per_minute', 60);
            $install = $request->attributes->get(AuthenticateInstall::REQUEST_ATTRIBUTE);
            $key = $install instanceof Install ? 'install:'.$install->install_id : 'ip:'.(string) $request->ip();

            return Limit::perMinute($perMinute)->by($key);
        });
    }
}
