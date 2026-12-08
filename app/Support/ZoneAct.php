<?php

namespace App\Support;

final readonly class ZoneAct
{
    public function __construct(
        public string $name,
        public string $place,
        public int $from,
        public int $to,
        public ?string $art,
    ) {}

    public function span(): int
    {
        return $this->to - $this->from + 1;
    }

    public function contains(int $level): bool
    {
        return $level >= $this->from && $level <= $this->to;
    }
}
