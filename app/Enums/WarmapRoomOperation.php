<?php

namespace App\Enums;

enum WarmapRoomOperation: string
{
    case SetStart = 'set_start';
    case SetStrategy = 'set_strategy';
    case AddObjective = 'add_objective';
    case RemoveObjective = 'remove_objective';
    case ReorderObjectives = 'reorder_objectives';
    case ClearObjectives = 'clear_objectives';
    case AddOrder = 'add_order';
    case RemoveOrder = 'remove_order';
    case AssignOrder = 'assign_order';
    case RotateInvite = 'rotate_invite';
    case ClaimOrder = 'claim_order';
    case RenewClaim = 'renew_claim';
    case ReleaseClaim = 'release_claim';
    case CompleteOrder = 'complete_order';
    case ReopenOrder = 'reopen_order';

    public function requiresLeader(): bool
    {
        return match ($this) {
            self::ClaimOrder, self::RenewClaim, self::ReleaseClaim, self::CompleteOrder, self::ReopenOrder => false,
            default => true,
        };
    }
}
