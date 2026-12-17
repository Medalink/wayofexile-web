<?php

namespace App\Enums;

enum WarmapFaction: string
{
    case Ezomyte = 'Ezomyte';
    case Maraketh = 'Maraketh';
    case Karui = 'Karui';

    public function archetype(): string
    {
        return match ($this) {
            self::Ezomyte => 'River Keep',
            self::Maraketh => 'Desert Rampart',
            self::Karui => 'Island Stronghold',
        };
    }

    public function color(): string
    {
        return match ($this) {
            self::Ezomyte => '#3c7ebd',
            self::Maraketh => '#ffd770',
            self::Karui => '#95bc36',
        };
    }
}
