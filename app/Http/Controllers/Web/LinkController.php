<?php

namespace App\Http\Controllers\Web;

use App\Actions\Install\RedeemLinkCodeAction;
use App\Http\Requests\RedeemLinkCodeRequest;
use Illuminate\Contracts\View\View;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

final class LinkController
{
    public function show(Request $request): View
    {
        $prefillCode = is_string($request->query('code')) ? strtoupper(trim($request->query('code'))) : '';

        return view('link', [
            'prefillCode' => $prefillCode,
        ]);
    }

    public function redeem(RedeemLinkCodeRequest $request, RedeemLinkCodeAction $action): RedirectResponse
    {
        $validated = $request->validated();
        $result = $action->handle(
            rawCode: (string) $validated['code'],
            accountName: (string) $validated['account_name'],
        );

        if (! $result->ok) {
            return redirect()
                ->route('link.show')
                ->withInput($request->only('code', 'account_name'))
                ->withErrors(['code' => $result->error ?? 'Could not link install.']);
        }

        return redirect()
            ->route('link.show')
            ->with('linked_account', $result->accountName);
    }
}
