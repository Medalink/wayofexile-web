<?php

namespace App\Http\Controllers\Web;

use App\Actions\Warmap\GetWarmapAction;
use App\Http\Requests\WarmapQueryRequest;
use Illuminate\Contracts\View\View;

final class WarmapController
{
    public function __invoke(WarmapQueryRequest $request, GetWarmapAction $action): View
    {
        return view('warmap', ['warmap' => $action->handle($request->league())]);
    }
}
