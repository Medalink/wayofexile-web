<?php

namespace App\Support;

use App\Actions\Character\ListCharactersResult;

final readonly class HomePage
{
    public const MAX_PINS = 8;

    /**
     * @param  list<CharacterCard>  $cards
     * @param  list<PathPin>  $pins
     */
    public function __construct(
        public FeaturedStage $stage,
        public array $cards,
        public array $pins,
        public bool $sample,
    ) {}

    public static function from(ListCharactersResult $result): self
    {
        $characters = $result->characters;
        $featured = $result->featured;
        $sample = $featured === null;
        $stage = $featured !== null ? FeaturedStage::from($featured) : FeaturedStage::sample();

        $cards = array_values($characters->map(static fn ($character): CharacterCard => CharacterCard::from($character))->all());

        $pins = $sample ? [self::samplePin($stage)] : [];
        foreach ($characters->take(self::MAX_PINS) as $character) {
            if ($character->level === null) {
                continue;
            }
            $pins[] = new PathPin(
                name: $character->name,
                url: route('characters.show', $character->slug),
                level: $character->level,
                color: Format::classColor($character->class_name),
            );
        }

        return new self($stage, $cards, PathLayout::assignRows($pins), $sample);
    }

    private static function samplePin(FeaturedStage $stage): PathPin
    {
        return new PathPin($stage->name, '#characters', (int) $stage->level, $stage->color);
    }
}
