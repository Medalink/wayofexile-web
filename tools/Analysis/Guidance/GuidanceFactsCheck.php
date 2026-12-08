<?php

namespace WayOfExile\Analysis\Guidance;

final class GuidanceFactsCheck
{
    /**
     * @param  list<string>  $paths
     * @return list<string>
     */
    public static function check(array $paths, int $level): array
    {
        $violations = [];
        foreach ($paths as $path) {
            if (! is_file($path)) {
                continue;
            }
            foreach (file($path, FILE_IGNORE_NEW_LINES) ?: [] as $index => $line) {
                if (preg_match('/larastan/i', $line) === 1 && preg_match('/level (\d+)/i', $line, $matches) === 1 && (int) $matches[1] !== $level) {
                    $violations[] = $path.':'.($index + 1).': '.trim($line).' contradicts the PHPStan level '.$level.' in phpstan.neon';
                }
            }
        }

        return $violations;
    }
}
