<?php

namespace App\Enums;

enum WarmapRoomOrderAction: string
{
    case Attack = 'attack';
    case Defend = 'defend';
    case Mark = 'mark';
    case Scout = 'scout';
}
