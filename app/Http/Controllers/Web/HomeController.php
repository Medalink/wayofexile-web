<?php

namespace App\Http\Controllers\Web;

use App\Actions\Character\ListCharactersAction;
use App\Support\HomePage;
use Illuminate\Contracts\View\View;
use Illuminate\Http\Request;

final class HomeController
{
    public function __invoke(Request $request, ListCharactersAction $action): View
    {
        $search = is_string($request->query('q')) ? trim($request->query('q')) : '';
        $result = $action->handle(search: $search !== '' ? $search : null, limit: 60);

        return view('home', [
            'page' => HomePage::from($result),
            'totalCharacters' => $result->totalCharacters,
            'totalMapsCompleted' => $result->totalMapsCompleted,
            'totalSyncs' => $result->totalSyncs,
            'search' => $search,
            'releaseVersion' => (string) config('wayofexile.release_version', '0.1.0'),
            'downloadUrl' => (string) config('wayofexile.download_url', 'https://github.com/Medalink/wayofexile-app/releases/latest'),
        ]);
    }
}
