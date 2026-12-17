<?php

namespace App\Enums;

enum WarmapLeague: string
{
    case Sc = 'sc';
    case Hc = 'hc';
    case Ssf = 'ssf';
    case HcSsf = 'hcssf';

    public function apiName(): string
    {
        return ($this === self::Sc ? '' : $this->shortLabel().' ').'Conquerors of Wraeclast';
    }

    public function label(): string
    {
        return match ($this) {
            self::Sc => 'Softcore',
            self::Hc => 'Hardcore',
            self::Ssf => 'Solo Self-Found',
            self::HcSsf => 'Hardcore Solo Self-Found',
        };
    }

    public function shortLabel(): string
    {
        return match ($this) {
            self::HcSsf => 'HC SSF',
            default => strtoupper($this->value),
        };
    }

    public static function fromInput(?string $value): self
    {
        return self::from($value ?? self::Sc->value);
    }

    /** @return array{slug:string,name:string,label:string,shortLabel:string} */
    public function metadata(): array
    {
        return ['slug' => $this->value, 'name' => $this->apiName(), 'label' => $this->label(), 'shortLabel' => $this->shortLabel()];
    }
}
