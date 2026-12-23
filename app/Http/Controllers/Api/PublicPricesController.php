<?php

namespace App\Http\Controllers\Api;

use App\Actions\Prices\GetLeaguePricesAction;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class PublicPricesController
{
    public function __invoke(Request $request, string $slug, GetLeaguePricesAction $action): JsonResponse|Response
    {
        $entry = $action->handle($slug);
        if ($entry === null) {
            return response()->json([
                'error' => 'not_found',
                'message' => 'League prices not found.',
            ], 404);
        }

        $etag = $entry['etag'];
        $maxAge = (int) config('wayofexile.prices.cache_seconds', 300);
        $headers = [
            'ETag' => $etag,
            'Cache-Control' => "public, max-age={$maxAge}",
        ];

        $ifNoneMatch = trim((string) $request->header('If-None-Match', ''));
        if ($ifNoneMatch !== '' && $this->matchesEtag($ifNoneMatch, $etag)) {
            return response()->noContent(304, $headers);
        }

        return response($entry['encoded'], 200, $headers + ['Content-Type' => 'application/json']);
    }

    private function matchesEtag(string $header, string $etag): bool
    {
        foreach (explode(',', $header) as $candidate) {
            $trimmed = trim($candidate);
            if ($trimmed === '*' || $trimmed === $etag || $trimmed === 'W/'.$etag) {
                return true;
            }
        }

        return false;
    }
}
