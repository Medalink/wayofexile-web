<?php

namespace App\Http\Controllers\Api;

use App\Actions\Guild\CreateGuildAction;
use App\Actions\Guild\JoinGuildAction;
use App\Actions\Guild\LeaveGuildAction;
use App\Actions\Guild\ListMyGuildsAction;
use App\Actions\Guild\RemoveGuildMemberAction;
use App\Actions\Guild\RotateGuildInviteAction;
use App\Http\Middleware\AuthenticateInstall;
use App\Http\Requests\CreateGuildRequest;
use App\Http\Requests\JoinGuildRequest;
use App\Models\Install;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class GuildController
{
    public function index(Request $request, ListMyGuildsAction $action): JsonResponse
    {
        $install = $this->installFrom($request);

        return response()->json([
            'guilds' => $action->handle($install),
        ]);
    }

    public function store(CreateGuildRequest $request, CreateGuildAction $action): JsonResponse
    {
        $install = $this->installFrom($request);
        $validated = $request->validated();
        $result = $action->handle(
            install: $install,
            name: (string) $validated['name'],
            tag: is_string($validated['tag'] ?? null) ? $validated['tag'] : null,
            description: is_string($validated['description'] ?? null) ? $validated['description'] : null,
        );

        return response()->json($result, 201);
    }

    public function join(JoinGuildRequest $request, JoinGuildAction $action): JsonResponse
    {
        $install = $this->installFrom($request);
        $result = $action->handle(
            install: $install,
            inviteCode: (string) $request->validated('inviteCode'),
        );

        return response()->json([
            'guild' => $result['guild'],
            'role' => $result['role'],
            'myRole' => $result['myRole'],
            'myMemberId' => $result['myMemberId'],
            'joined' => $result['joined'],
        ], $result['joined'] ? 201 : 200);
    }

    public function rotateInvite(Request $request, string $slug, RotateGuildInviteAction $action): JsonResponse
    {
        $install = $this->installFrom($request);

        return response()->json($action->handle($install, $slug));
    }

    public function leave(Request $request, string $slug, LeaveGuildAction $action): Response
    {
        $install = $this->installFrom($request);
        $action->handle($install, $slug);

        return response()->noContent();
    }

    public function removeMember(Request $request, string $slug, int $member, RemoveGuildMemberAction $action): Response
    {
        $install = $this->installFrom($request);
        $action->handle($install, $slug, $member);

        return response()->noContent();
    }

    private function installFrom(Request $request): Install
    {
        $install = $request->attributes->get(AuthenticateInstall::REQUEST_ATTRIBUTE);
        if (! $install instanceof Install) {
            abort(401, 'Invalid install credentials.');
        }

        return $install;
    }
}
