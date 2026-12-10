/** Round an axis max up to a friendly value (10, 20, 25, 50, …), never below `floor`. */
export function niceMax(values: number[], floor = 10, ceiling = 100): number {
    const peak = Math.max(floor, ...values);
    if (peak <= 10) return 10;
    if (peak <= 20) return Math.ceil(peak / 5) * 5;
    if (peak <= 50) return Math.ceil(peak / 10) * 10;
    return Math.min(ceiling, Math.ceil(peak / 20) * 20);
}

/** Evenly spaced ticks from 0 to `max` on round steps (0/25/50…, 0/5/10/15, 0/10/20/30). */
export function ticks(max: number): number[] {
    const count =
        [4, 5, 3].find((n) => {
            const step = max / n;
            return Number.isInteger(step) && (step % 5 === 0 || step <= 2);
        }) ?? 4;

    return Array.from({ length: count + 1 }, (_, index) => Math.round((max * index) / count));
}
