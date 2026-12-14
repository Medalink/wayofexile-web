<?php

namespace WayOfExile\Analysis\Manifest;

final class RangeConstraintCheck
{
    /**
     * @return list<string>
     */
    public static function check(string $manifestPath): array
    {
        $manifest = json_decode((string) file_get_contents($manifestPath), associative: true, flags: JSON_THROW_ON_ERROR);
        $violations = [];
        foreach (['require', 'require-dev'] as $section) {
            foreach ($manifest[$section] ?? [] as $package => $constraint) {
                if (str_contains($package, '/') && preg_match('/^[=~]?v?\d|\.\*/', $constraint) === 1) {
                    $violations[] = "{$manifestPath}: {$section} {$package} \"{$constraint}\"";
                }
            }
        }

        return $violations;
    }
}
