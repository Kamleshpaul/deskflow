import { addDays, format, parseISO } from 'date-fns';
import { CalendarPlus, Check } from 'lucide-react';

import { cn } from '@/lib/utils';
import { isBookableDay, SLOT_LABELS } from '@/lib/booking';
import type { BookingRules, BookingSlot } from '@/types/models';

export interface WeekBooking {
    id: number;
    date: string;
    seatLabel: string;
    floorId: number | null;
    floorName: string;
    slot: BookingSlot;
}

interface Props {
    /** Today as `yyyy-MM-dd`, from the server. */
    today: string;
    /** The day the map below shows, so its tile reads as selected. */
    selected: string | null;
    bookings: WeekBooking[];
    rules: BookingRules | null;
    canBook: boolean;
    onSelect: (date: string, floorId: number | null) => void;
}

/**
 * The member's next seven days at a glance: the seat they hold each day, or a
 * one-tap way to book it. Tapping a day points the map below at that day.
 */
export default function MyWeekStrip({ today, selected, bookings, rules, canBook, onSelect }: Props) {
    const start = parseISO(today);
    const days = Array.from({ length: 7 }, (_, index) => addDays(start, index));

    return (
        <section aria-label="Your next 7 days" className="flex flex-col gap-2">
            <h2 className="text-sm font-medium text-muted-foreground">Your next 7 days</h2>
            <ol className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-7">
                {days.map((day, index) => {
                    const date = format(day, 'yyyy-MM-dd');
                    const mine = bookings.filter((booking) => booking.date === date);
                    const bookable = canBook && (rules ? isBookableDay(day, rules, start) : true);
                    const isSelected = selected === date;
                    const label = index === 0 ? 'Today' : index === 1 ? 'Tomorrow' : format(day, 'EEEE');

                    if (mine.length === 0 && !bookable) {
                        return (
                            <li
                                key={date}
                                className="flex w-32 shrink-0 snap-start flex-col gap-1 rounded-xl border border-dashed p-3 text-muted-foreground sm:w-auto"
                            >
                                <span className="text-xs">{label}</span>
                                <span className="text-sm font-medium">{format(day, 'd MMM')}</span>
                                <span className="mt-auto text-xs">Not bookable</span>
                            </li>
                        );
                    }

                    return (
                        <li key={date} className="w-32 shrink-0 snap-start sm:w-auto">
                            <button
                                type="button"
                                onClick={() => onSelect(date, mine[0]?.floorId ?? null)}
                                aria-current={isSelected ? 'date' : undefined}
                                className={cn(
                                    'flex h-full w-full flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                                    mine.length > 0 && 'border-primary/30 bg-primary/5',
                                    isSelected && 'ring-2 ring-primary',
                                )}
                            >
                                <span className="text-xs text-muted-foreground">{label}</span>
                                <span className="text-sm font-medium">{format(day, 'd MMM')}</span>
                                {mine.length > 0 ? (
                                    mine.map((booking) => (
                                        <span key={booking.id} className="flex w-full min-w-0 flex-col text-xs">
                                            <span className="flex items-center gap-1">
                                                <Check className="size-3 shrink-0 text-primary" aria-hidden />
                                                <span className="font-semibold">{booking.seatLabel}</span>
                                                {booking.slot !== 'full_day' && (
                                                    <span>· {SLOT_LABELS[booking.slot]}</span>
                                                )}
                                            </span>
                                            <span className="truncate pl-4 text-muted-foreground">
                                                {booking.floorName}
                                            </span>
                                        </span>
                                    ))
                                ) : (
                                    <span className="mt-auto flex items-center gap-1 text-xs font-medium text-primary">
                                        <CalendarPlus className="size-3" aria-hidden /> Book a seat
                                    </span>
                                )}
                            </button>
                        </li>
                    );
                })}
            </ol>
        </section>
    );
}
