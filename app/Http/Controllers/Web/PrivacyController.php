<?php

namespace App\Http\Controllers\Web;

use App\Enums\UploadGroup;
use Illuminate\Contracts\View\View;

final class PrivacyController
{
    public function __invoke(): View
    {
        return view('privacy', [
            'groups' => UploadGroup::cases(),
        ]);
    }
}
