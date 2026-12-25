<?php

namespace App\Http\Controllers\Web;

use App\Actions\GetHomeAction;
use App\Http\Requests\HomeQueryRequest;
use App\Support\HomePage;
use Illuminate\Contracts\View\View;

final class HomeController
{
    public function __invoke(HomeQueryRequest $request, GetHomeAction $action): View
    {
        $search = $request->string('q')->trim()->toString();
        $home = $action->handle($search);
        $result = $home->characters;

        return view('home', [
            'page' => HomePage::from($result),
            'warmapSummary' => $home->warmapSummary,
            'totalCharacters' => $result->totalCharacters,
            'totalMapsCompleted' => $result->totalMapsCompleted,
            'totalSyncs' => $result->totalSyncs,
            'search' => $search,
        ]);
    }
}
