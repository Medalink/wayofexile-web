<?php

namespace App\Http\Middleware;

use App\Models\Install;
use Closure;
use Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class AuthenticateInstall implements AuthenticatesRequests
{
    public const REQUEST_ATTRIBUTE = 'wayofexile.install';

    public function handle(Request $request, Closure $next): Response
    {
        $installId = trim((string) $request->header('x-install-id', ''));
        $token = (string) $request->bearerToken();
        if ($installId === '' || $token === '') {
            return $this->unauthorized();
        }

        $install = Install::query()
            ->where('install_id', $installId)
            ->first();

        if (! $install instanceof Install) {
            return $this->unauthorized();
        }

        $candidateHash = hash('sha256', $token);
        if (! hash_equals($install->token_hash, $candidateHash)) {
            return $this->unauthorized();
        }

        $request->attributes->set(self::REQUEST_ATTRIBUTE, $install);

        return $next($request);
    }

    private function unauthorized(): Response
    {
        return response()->json([
            'error' => 'unauthorized',
            'message' => 'Invalid install credentials.',
        ], 401);
    }
}
