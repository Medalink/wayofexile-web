<?php

namespace App\Http\Requests;

use App\Enums\UploadGroup;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class SyncUploadRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $maxBytes = (int) config('wayofexile.max_sync_bytes', 262144);
        $declared = (int) $this->header('content-length', '0');
        if ($declared > $maxBytes || strlen($this->getContent()) > $maxBytes) {
            abort(413, 'Upload payload exceeds the maximum allowed size.');
        }
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'schemaVersion' => ['required', 'integer', Rule::in([1])],
            'appVersion' => ['required', 'string', 'max:32'],
            'groups' => ['present', 'array', 'max:6'],
            'groups.*' => ['required', 'string', Rule::in(UploadGroup::allValues())],

            'character' => ['required', 'array'],
            'character.name' => ['nullable', 'string', 'max:80'],
            'character.class' => ['nullable', 'string', 'max:64'],
            'character.level' => ['nullable', 'integer', 'min:1', 'max:100'],
            'character.patch' => ['nullable', 'string', 'max:32'],
            'character.areaId' => ['nullable', 'string', 'max:96'],
            'character.areaName' => ['nullable', 'string', 'max:120'],

            'sessions' => ['nullable', 'array'],
            'sessions.sessionSecs' => ['required_with:sessions', 'integer', 'min:0', 'max:315360000'],
            'sessions.loadSecs' => ['required_with:sessions', 'numeric', 'min:0', 'max:31536000'],

            'areas' => ['nullable', 'array'],
            'areas.visitedAreas' => ['nullable', 'array'],
            'areas.visitedAreas.*' => ['string', 'max:96'],
            'areas.mapRuns' => ['nullable', 'array', 'max:200'],
            'areas.mapRuns.*' => ['array'],
            'areas.mapRuns.*.areaId' => ['required', 'string', 'max:96'],
            'areas.mapRuns.*.areaName' => ['required', 'string', 'max:120'],
            'areas.mapRuns.*.areaLevel' => ['required', 'integer', 'min:0', 'max:100'],
            'areas.mapRuns.*.tier' => ['required', 'integer', 'min:0', 'max:30'],
            'areas.mapRuns.*.startedTs' => ['nullable', 'string', 'max:32'],
            'areas.mapRuns.*.secs' => ['required', 'integer', 'min:0', 'max:86400'],
            'areas.mapRuns.*.deaths' => ['required', 'integer', 'min:0', 'max:10000'],
            'areas.mapRuns.*.portals' => ['required', 'integer', 'min:0', 'max:1000'],
            'areas.mapRuns.*.active' => ['required', 'boolean'],
            'areas.mapsCompleted' => ['required_with:areas', 'integer', 'min:0', 'max:1000000'],
            'areas.mapAvgSecs' => ['nullable', 'integer', 'min:0', 'max:86400'],

            'levels' => ['nullable', 'array'],
            'levels.levelTimes' => ['nullable', 'array', 'max:100'],
            'levels.levelTimes.*' => ['array'],
            'levels.levelTimes.*.level' => ['required', 'integer', 'min:0', 'max:100'],
            'levels.levelTimes.*.secs' => ['required', 'integer', 'min:0', 'max:315360000'],
            'levels.levelTimes.*.deaths' => ['required', 'integer', 'min:0', 'max:100000'],
            'levels.levelTimes.*.done' => ['required', 'boolean'],
            'levels.xpPerHour' => ['nullable', 'integer', 'min:0', 'max:100000000000'],

            'deaths' => ['nullable', 'array'],
            'deaths.deaths' => ['nullable', 'integer', 'min:0', 'max:1000000'],

            'rewards' => ['nullable', 'array'],
            'rewards.rewardsEarned' => ['nullable', 'array'],
            'rewards.rewardsEarned.*' => ['string', 'max:160'],
            'rewards.campaignBonuses' => ['nullable', 'array', 'max:100'],
            'rewards.campaignBonuses.*' => ['array'],
            'rewards.campaignBonuses.*.stopId' => ['required', 'string', 'max:64'],
            'rewards.campaignBonuses.*.group' => ['required', 'string', 'max:40'],
            'rewards.campaignBonuses.*.areaName' => ['required', 'string', 'max:120'],
            'rewards.campaignBonuses.*.level' => ['required', 'integer', 'min:0', 'max:100'],
            'rewards.campaignBonuses.*.reward' => ['required', 'string', 'max:160'],
            'rewards.campaignBonuses.*.boss' => ['nullable', 'string', 'max:120'],
            'rewards.campaignBonuses.*.status' => ['required', 'string', Rule::in(['earned', 'missed', 'upcoming'])],
            'rewards.campaignBonuses.*.autoDetected' => ['required', 'boolean'],

            'build' => ['nullable', 'array'],
            'build.name' => ['required_with:build', 'string', 'max:160'],
            'build.author' => ['nullable', 'string', 'max:120'],
            'build.format' => ['required_with:build', 'string', Rule::in(['build', 'pob2', 'maxroll'])],
            'build.ascendancy' => ['nullable', 'string', 'max:80'],
            'build.sourceUrl' => ['nullable', 'string', 'max:2048'],
            'build.skillCount' => ['required_with:build', 'integer', 'min:0', 'max:500'],
            'build.itemCount' => ['required_with:build', 'integer', 'min:0', 'max:500'],
            'build.passiveCount' => ['required_with:build', 'integer', 'min:0', 'max:2000'],
        ];
    }
}
