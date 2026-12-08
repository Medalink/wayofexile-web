<?php

namespace App\Support;

final readonly class PathPin
{
    public const FLIP_AFTER = 70;

    public function __construct(
        public string $name,
        public string $url,
        public int $level,
        public string $color,
        public int $row = 0,
        public bool $flag = true,
    ) {}

    public function flipped(): bool
    {
        return $this->level > self::FLIP_AFTER;
    }

    public function label(): string
    {
        return $this->name.', level '.$this->level;
    }

    public function withRow(int $row): self
    {
        return new self($this->name, $this->url, $this->level, $this->color, $row);
    }

    public function withoutFlag(): self
    {
        return new self($this->name, $this->url, $this->level, $this->color, 0, false);
    }
}
